package app.tapu;

import android.content.res.AssetManager;
import android.util.Base64;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The server inside the app. It hands out the game's files, and passes messages between
 * players and the "engine": the worker in this phone's own page that runs the match.
 * Anything only this app may use (/engine, /addresses, /nearby) needs the random key.
 */
final class Relay {
    static final int PORT = 8777, MAX_PLAYERS = 32, MAX_MESSAGE = 4096, MAX_ENGINE_MESSAGE = 1 << 20;
    final String key;
    int port;
    private final AssetManager assets;
    private ServerSocket server;
    private final Map<Integer, Peer> peers = new ConcurrentHashMap<>();
    private final AtomicInteger ids = new AtomicInteger(1), open = new AtomicInteger();
    private volatile Peer engine;
    private volatile String hello = "{\"tapu\":0}";

    Relay(AssetManager assets) {
        this.assets = assets;
        byte[] b = new byte[18]; new SecureRandom().nextBytes(b);
        key = Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    void start() throws IOException {
        IOException last = null;
        for (int i = 0; i < 15 && server == null; i++) { // a copy of the app that is still closing can hold the usual port for a moment
            try { server = listen(port = PORT); } catch (IOException e) { last = e; try { Thread.sleep(100); } catch (InterruptedException stop) { break; } }
        }
        if (server == null) for (port = PORT + 1; port < PORT + 10; port++) {
            try { server = listen(port); break; } catch (IOException e) { last = e; }
        }
        if (server == null) throw last;
        thread("accept", () -> { while (!server.isClosed()) { try { Socket s = server.accept(); if (open.get() > 160) { s.close(); continue; } open.incrementAndGet(); thread("peer", () -> { try { serve(s); } catch (Exception ignored) { } finally { open.decrementAndGet(); shut(s); } }); } catch (IOException ignored) { } } });
    }

    private static ServerSocket listen(int port) throws IOException {
        ServerSocket s = new ServerSocket();
        try { s.setReuseAddress(true); s.bind(new InetSocketAddress(port), 64); return s; } catch (IOException e) { shut(s); throw e; }
    }

    void stop() { shut(server); Peer e = engine; if (e != null) e.close(); for (Peer p : peers.values()) p.close(); }

    private static void thread(String name, Runnable r) { Thread t = new Thread(r, "tapu-" + name); t.setDaemon(true); t.start(); }
    private static void shut(java.io.Closeable c) { try { if (c != null) c.close(); } catch (IOException ignored) { } }

    // ---------------------------------------------------------------- HTTP
    private void serve(Socket s) throws Exception {
        s.setTcpNoDelay(true); s.setSoTimeout(8000);
        DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream(), 16384));
        OutputStream out = s.getOutputStream();
        int[] budget = {16384};
        String[] first = line(in, budget).split(" ");
        Map<String, String> head = new HashMap<>();
        for (String l; !(l = line(in, budget)).isEmpty(); ) { int c = l.indexOf(':'); if (c > 0) head.put(l.substring(0, c).trim().toLowerCase(Locale.ROOT), l.substring(c + 1).trim()); }
        if (first.length < 2 || !first[0].equals("GET")) { reply(out, "405 Method Not Allowed", "text/plain", new byte[0]); return; }
        String path = first[1], query = ""; int q = path.indexOf('?'); if (q >= 0) { query = path.substring(q + 1); path = path.substring(0, q); }
        boolean mine = s.getInetAddress().isLoopbackAddress() && query.equals("key=" + key);

        if ("websocket".equalsIgnoreCase(head.get("upgrade")) && head.get("sec-websocket-key") != null) {
            boolean asEngine = path.equals("/engine");
            if (asEngine ? !mine : engine == null || peers.size() >= MAX_PLAYERS) { reply(out, "503 Service Unavailable", "text/plain", new byte[0]); return; }
            byte[] sha = MessageDigest.getInstance("SHA-1").digest((head.get("sec-websocket-key") + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.US_ASCII));
            out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + Base64.encodeToString(sha, Base64.NO_WRAP) + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush(); s.setSoTimeout(0);
            Peer p = new Peer(s, out);
            if (asEngine) runEngine(p, in); else runPlayer(p, in);
            return;
        }
        if (path.equals("/hello")) reply(out, "200 OK", "application/json", hello.getBytes(StandardCharsets.UTF_8));
        else if (path.equals("/addresses") && mine) { StringBuilder b = new StringBuilder("["); for (InterfaceAddress a : networks()) b.append(b.length() > 1 ? "," : "").append("\"http://").append(a.getAddress().getHostAddress()).append(':').append(port).append('"'); reply(out, "200 OK", "application/json", b.append(']').toString().getBytes(StandardCharsets.UTF_8)); }
        else if (path.equals("/nearby") && mine) { s.setSoTimeout(0); reply(out, "200 OK", "application/json", nearby().getBytes(StandardCharsets.UTF_8)); }
        else file(out, path.equals("/") ? "/index.html" : path);
    }

    private static String line(InputStream in, int[] budget) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != '\n'; ) { if (c < 0 || --budget[0] < 0) throw new IOException("bad request"); if (c != '\r') b.append((char) c); }
        return b.toString();
    }

    private void file(OutputStream out, String path) throws IOException {
        String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".svg") ? "image/svg+xml" : null;
        if (type == null || path.contains("..") || path.contains("//")) { reply(out, "404 Not Found", "text/plain", new byte[0]); return; }
        boolean code = path.startsWith("/shared/") || path.startsWith("/server/");
        try (InputStream f = assets.open("www" + (code ? "" : "/public") + path)) {
            ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[32768]; for (int n; (n = f.read(buf)) > 0; ) b.write(buf, 0, n);
            reply(out, "200 OK", type + "; charset=utf-8", b.toByteArray());
        } catch (java.io.FileNotFoundException e) { reply(out, "404 Not Found", "text/plain", new byte[0]); }
    }

    private static void reply(OutputStream out, String status, String type, byte[] body) throws IOException {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length + "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(body); out.flush();
    }

    // ---------------------------------------------------------------- players and the engine
    private void runEngine(Peer p, DataInputStream in) {
        Peer old = engine; engine = p;
        if (old != null) { old.close(); for (Peer x : peers.values()) x.close(); } // a new room: everyone joins again
        try {
            for (byte[] m; (m = p.read(in, MAX_ENGINE_MESSAGE)) != null; ) {
                int at = 0; while (at < m.length && m[at] != '|') at++;
                if (at == 0 || at >= m.length) continue;
                if (m[0] == '=') { hello = new String(m, at + 1, m.length - at - 1, StandardCharsets.UTF_8); continue; }
                Peer to = peers.get(Integer.parseInt(new String(m, 1, at - 1, StandardCharsets.US_ASCII)));
                if (to == null) continue;
                if (m[0] == '.') to.send(m, at + 1, m.length - at - 1); else if (m[0] == '-') to.finish();
            }
        } catch (Exception ignored) {
        } finally {
            p.close();
            if (engine == p) { engine = null; hello = "{\"tapu\":0}"; for (Peer x : peers.values()) x.close(); }
        }
    }

    private void runPlayer(Peer p, DataInputStream in) {
        int id = ids.getAndIncrement(); peers.put(id, p); tell("+" + id + "|", null);
        try { for (byte[] m; (m = p.read(in, MAX_MESSAGE)) != null; ) tell("." + id + "|", m); } catch (Exception ignored) { } finally { peers.remove(id); p.close(); tell("-" + id + "|", null); }
    }

    private void tell(String mark, byte[] body) {
        Peer e = engine; if (e == null) return;
        byte[] a = mark.getBytes(StandardCharsets.US_ASCII), m = new byte[a.length + (body == null ? 0 : body.length)];
        System.arraycopy(a, 0, m, 0, a.length); if (body != null) System.arraycopy(body, 0, m, a.length, body.length);
        e.send(m, 0, m.length);
    }

    /** One WebSocket. Writing happens on its own thread, so one slow phone never holds up the rest. */
    private static final class Peer {
        private static final byte[] END = new byte[0];
        private final Socket socket; private final OutputStream out;
        private final ArrayBlockingQueue<byte[]> queue = new ArrayBlockingQueue<>(1200);
        Peer(Socket socket, OutputStream out) {
            this.socket = socket; this.out = out;
            thread("write", () -> { try { for (byte[] f; (f = queue.take()) != END; ) { out.write(f); if (queue.isEmpty()) out.flush(); } } catch (Exception ignored) { } finally { close(); } });
        }
        void send(byte[] m, int off, int n) { frame(1, m, off, n); }
        private void frame(int op, byte[] m, int off, int n) {
            int h = n < 126 ? 2 : n < 65536 ? 4 : 10; byte[] f = new byte[h + n]; f[0] = (byte) (0x80 | op);
            if (h == 2) f[1] = (byte) n; else if (h == 4) { f[1] = 126; f[2] = (byte) (n >> 8); f[3] = (byte) n; } else { f[1] = 127; for (int i = 0; i < 8; i++) f[2 + i] = (byte) ((long) n >> (56 - 8 * i)); }
            System.arraycopy(m, off, f, h, n);
            if (!queue.offer(f)) close(); // hopelessly behind: let it reconnect
        }
        void finish() { frame(8, new byte[]{0x0F, (byte) 0xA1}, 0, 2); if (!queue.offer(END)) close(); } // 4001
        void close() { shut(socket); queue.clear(); queue.offer(END); }

        /** The next whole message, or null when the other side is done. */
        byte[] read(DataInputStream in, int max) throws IOException {
            ByteArrayOutputStream parts = null;
            while (true) {
                int a = in.read(); if (a < 0) return null;
                int b = in.readUnsignedByte(), op = a & 15; long n = b & 127;
                if (n == 126) n = in.readUnsignedShort(); else if (n == 127) n = in.readLong();
                if ((b & 128) == 0 || n < 0 || n > max || (parts != null && parts.size() + n > max)) return null;
                byte[] mask = new byte[4], m = new byte[(int) n]; in.readFully(mask); in.readFully(m);
                for (int i = 0; i < m.length; i++) m[i] ^= mask[i & 3];
                if (op == 8) return null;
                if (op == 9) { frame(10, m, 0, m.length); continue; }
                if (op == 10) continue;
                if ((a & 128) != 0 && parts == null) return m;
                if (parts == null) parts = new ByteArrayOutputStream();
                parts.write(m); if ((a & 128) != 0) return parts.toByteArray();
            }
        }
    }

    // ---------------------------------------------------------------- finding other games
    /** This phone's own Wi-Fi, hotspot and cable networks; never the mobile data one. */
    private static List<InterfaceAddress> networks() {
        List<InterfaceAddress> r = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint() || n.getName().matches("(rmnet|ccmni|pdp|v4-|dummy|tun|clat|ifb).*")) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getAddress() instanceof Inet4Address && a.getAddress().isSiteLocalAddress()) r.add(a);
            }
        } catch (Exception ignored) { }
        return r;
    }

    /** Asks every address on the local network whether it is hosting Tapu. Takes about two seconds. */
    private String nearby() throws InterruptedException {
        List<String> found = Collections.synchronizedList(new ArrayList<>());
        Set<String> asked = new HashSet<>(); // two connections can share one network
        for (InterfaceAddress a : networks()) asked.add(a.getAddress().getHostAddress());
        ExecutorService pool = Executors.newFixedThreadPool(64);
        for (InterfaceAddress a : networks()) {
            byte[] me = a.getAddress().getAddress();
            for (int i = 1; i < 255; i++) {
                byte[] to = me.clone(); to[3] = (byte) i;
                if (!asked.add((to[0] & 255) + "." + (to[1] & 255) + "." + (to[2] & 255) + "." + i)) continue;
                pool.execute(() -> { String h = ask(to); if (h != null) found.add(h); });
            }
        }
        pool.shutdown(); if (!pool.awaitTermination(6, TimeUnit.SECONDS)) pool.shutdownNow();
        synchronized (found) { return "[" + String.join(",", found) + "]"; }
    }

    /** Tries the usual port, and the next ones only when the device is there but nothing answers on it. */
    private static String ask(byte[] ip) {
        for (int p = PORT; p < PORT + 3; p++) { try { return ask(ip, p); } catch (java.net.ConnectException e) { /* refused: try the next */ } }
        return null;
    }

    private static String ask(byte[] ip, int port) throws java.net.ConnectException {
        try (Socket s = new Socket()) {
            InetAddress to = InetAddress.getByAddress(ip);
            s.connect(new InetSocketAddress(to, port), 450); s.setSoTimeout(1200);
            s.getOutputStream().write(("GET /hello HTTP/1.1\r\nHost: tapu\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            InputStream in = s.getInputStream(); ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[1024];
            for (int n; b.size() < 4096 && (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            String t = b.toString("UTF-8"); int at = t.indexOf("{\"tapu\":1"), end = t.lastIndexOf('}'); if (at < 0 || end < at) return null;
            return new org.json.JSONObject(t.substring(at, end + 1)).put("at", to.getHostAddress() + ":" + port).toString();
        } catch (java.net.ConnectException e) { throw e;
        } catch (Exception e) { return null; }
    }
}
