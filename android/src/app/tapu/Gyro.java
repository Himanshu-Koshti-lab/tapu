package app.tapu;

import android.app.Activity;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.Surface;
import android.webkit.JavascriptInterface;

/** Adds up how far the phone itself has been turned. The page collects it once per frame to move the view. */
final class Gyro implements SensorEventListener {
    private final SensorManager sensors;
    private final Sensor sensor;
    private final Display display;
    private boolean wanted, shown, listening;
    private long last;
    private double yaw, pitch;

    Gyro(Activity a) {
        sensors = (SensorManager) a.getSystemService(Context.SENSOR_SERVICE);
        sensor = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        display = a.getWindowManager().getDefaultDisplay();
    }

    @JavascriptInterface public boolean has() { return sensor != null; }
    @JavascriptInterface public synchronized void run(boolean on) { wanted = on; update(); }
    /** "yaw pitch" in radians since the last call: left and up are positive, whichever way round the phone is held. */
    @JavascriptInterface public synchronized String take() { String s = yaw + " " + pitch; yaw = pitch = 0; return s; }

    synchronized void show(boolean on) { shown = on; update(); }

    /** The sensor uses battery, so it only runs during a match with the app in front. */
    private void update() {
        boolean on = wanted && shown && sensor != null;
        if (on == listening) return;
        listening = on;
        if (on) { last = 0; yaw = pitch = 0; sensors.registerListener(this, sensor, 5000, new Handler(Looper.getMainLooper())); } else sensors.unregisterListener(this);
    }

    @Override public synchronized void onSensorChanged(SensorEvent e) {
        double dt = last == 0 ? 0 : (e.timestamp - last) / 1e9; last = e.timestamp;
        if (dt <= 0 || dt > .1) return;
        // The sensor's axes belong to the phone held upright; turn them to match the screen.
        double x = e.values[0], y = e.values[1], right, up;
        switch (display.getRotation()) {
            case Surface.ROTATION_90: right = -y; up = x; break;
            case Surface.ROTATION_180: right = -x; up = -y; break;
            case Surface.ROTATION_270: right = y; up = -x; break;
            default: right = x; up = y;
        }
        if (Math.hypot(right, up) < .004) return; // lying still: sensor noise only
        yaw += up * dt; pitch += right * dt;
    }

    @Override public void onAccuracyChanged(Sensor s, int accuracy) { }
}
