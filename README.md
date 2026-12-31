# Tapu

An offline battle royale for one Wi-Fi network. A laptop or an Android phone hosts, everyone else joins from the app or a browser, and bots fill the empty places. No internet or accounts, and nothing to install to join from a browser.

You fly over the island in an aeroplane, come down by parachute, search houses and four tall blocks of flats for guns, and stay ahead of the monsoon. The last player or team standing wins.

**Watch the video** (56 seconds, with sound):

https://github.com/user-attachments/assets/f5315fa0-7abc-4203-a041-c545ff01781d

![A player firing a rifle across the courtyard of the old fort, in the rain](docs/screenshots/fort.webp)

| Fly in by aeroplane | Drop where you like |
| --- | --- |
| ![A small yellow and red propeller plane coming in over the island](docs/screenshots/plane.webp) | ![Coming down by parachute beside the old fort, with the lighthouse ahead](docs/screenshots/drop.webp) |
| **Fight floor by floor in the tall buildings** | **Hold the roof, if you can get up there** |
| ![A player in front of a pink block of flats with four floors, balconies and washing on the rails](docs/screenshots/flats.webp) | ![The view from a flat roof over the island, with the Ferris wheel, the old fort and the lighthouse](docs/screenshots/roof.webp) |
| **Practise in the training ground** | **Watch the monsoon close in** |
| ![Aiming at a moving target on the training ground](docs/screenshots/training.webp) | ![The island map with its named places and the safe circle](docs/screenshots/map.webp) |

## Play

    npm install     # once, needs internet
    npm start       # prints the address to share

Open http://localhost:8777 on the host. Friends scan the code in the lobby or type the address shown there. The first person in the room is the host: they pick solo, duo or squad, the bot level and the number of players, then start the match or the training ground.

If other devices cannot connect, the host's firewall is probably blocking the port. With ufw, allow it for your own network only:

    sudo ufw allow from 192.168.1.0/24 to any port 8777 proto tcp

`PORT=9000 npm start` uses another port.

## Android app

    ./android/build.sh      # makes android/tapu-<version>.apk, needs the Android SDK and Java 17 or newer

The app needs no laptop. **Play on this phone** runs the match on the phone itself, alone with bots or with friends on the same Wi-Fi or on the phone's hotspot. Friends with the app see the game under "Games on your Wi-Fi"; anyone else scans the code and plays in a browser. Games hosted on a laptop show up in the app too. If the hosting phone leaves, its match ends.

| Host from your phone | Play with touch controls |
| --- | --- |
| ![The lobby on a phone, with team and bot options and a code for friends to scan](docs/screenshots/phone-lobby.webp) | ![Running towards a house in a match, with the on-screen stick and buttons](docs/screenshots/phone-controls.webp) |

`android/tapu.keystore` and `android/keystore.pass` sign the app. Keep a private copy: without them an installed app cannot be updated.

To try it in the emulator, start it with `-no-snapshot`. A broken snapshot once made it use all the memory on this machine.

## Controls

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| W A S D | Move | Shift | Sprint |
| Space | Jump, climb a wall or a window, leave the plane | C | Crouch |
| Left mouse | Fire | Right mouse | Aim |
| 1 2 3, Q, wheel | Change gun | R | Reload |
| F | Swap for the gun at your feet | H | Chai (+30) or thali (full health) |
| G | Throw a patakha | M | Map, click to mark a spot |
| Tab | Scores | Esc | Menu and settings |

Ammo, vests, healing and a first gun are picked up by walking over them. Phones get on-screen controls. **Sprint** keeps running until you tap it again, aim, crouch or pull the stick back. In the Android app you also look around by turning the phone; the menu has its speed, and can limit it to aiming or switch it off.

## Code

- `shared/` map, movement and weapon numbers, used by both sides
- `server/` match rules, bots, pathfinding, networking
- `public/` graphics, sound, controls
- `android/` the app: a full-screen page and the small server that carries messages between phones
- `demo/` a bots-only match to watch: `python3 -m http.server 8779 --bind 127.0.0.1`, then open `/demo/`
- `npm test` runs the checks
