#!/bin/sh
# Cut the local 02A05 inverter takes used by src/ui/vvvf.ts from p02
# (BV1VGZiBPEjt p2, 48 kHz WAV) and the optional source bank into
# public/sounds/vvvf/. The recordings are third-party material and are not in
# the repository; the time ranges match the tables in src/data/audio/vvvf.ts.
#   usage: scripts/vvvf-clips.sh path/to/p02.wav [work/recordings/bilibili] [reference/line2/Measured_Data/Train_Performance]
# Optional second directory holds post-p1.m4a / pre-1.m4a / pre-2.m4a.
set -e
src="${1:?usage: $0 path/to/p02.wav}"
out="$(dirname "$0")/../public/sounds/vvvf"
mkdir -p "$out"
# a complete start under power, and a complete electric-brake stop
ffmpeg -v error -y -ss 6.2 -to 39.6 -i "$src" -ac 1 -c:a libmp3lame -b:a 112k "$out/traction.mp3"
ffmpeg -v error -y -ss 66.0 -to 96.8 -i "$src" -ac 1 -c:a libmp3lame -b:a 112k "$out/brake.mp3"
echo "wrote $out/traction.mp3 and $out/brake.mp3"

if [ -n "${2:-}" ]; then
  bank="$2"
  # Absolute times in the four source files; measured tables are relative to these cuts.
  ffmpeg -v error -y -ss 27.2 -to 51.7 -i "$bank/post-p1.m4a" -ac 1 -c:a libmp3lame -b:a 112k "$out/post-p1-traction.mp3"
  ffmpeg -v error -y -ss 91.4 -to 121.6 -i "$bank/post-p1.m4a" -ac 1 -c:a libmp3lame -b:a 112k "$out/post-p1-brake.mp3"
  ffmpeg -v error -y -ss 29.6 -to 54.7 -i "$bank/pre-1.m4a" -ac 1 -c:a libmp3lame -b:a 112k "$out/pre-1-traction.mp3"
  ffmpeg -v error -y -ss 99 -to 157 -i "$bank/pre-1.m4a" -ac 1 -c:a libmp3lame -b:a 112k "$out/pre-1-brake.mp3"
  ffmpeg -v error -y -ss 25 -to 45 -i "$bank/pre-2.m4a" -ac 1 -c:a libmp3lame -b:a 112k "$out/pre-2-traction.mp3"
  ffmpeg -v error -y -ss 86 -to 126.2 -i "$bank/pre-2.m4a" -ac 1 -c:a libmp3lame -b:a 112k "$out/pre-2-brake.mp3"
  echo "wrote six additional 02A05 local-only clips"
fi

# Older stock, cut from the user's MetroLog cabin recordings of 2026-12-04
# (third argument: the folder holding the ride folders, reference/line2/Measured_Data/Train_Performance).
# Times are seconds into each ride's audio.m4a; tables in src/data/lines/line2/vvvf.ts are relative to the cuts.
# Each cut is brought to the 02A05 takes' mean level (about -16 dB).
if [ -n "${3:-}" ]; then
  rides="$3"
  cut() { # ride-suffix from to name
    in=$(ls -d "$rides"/*_"$1")/audio.m4a
    mean=$(ffmpeg -hide_banner -ss "$2" -to "$3" -i "$in" -af volumedetect -f null - 2>&1 | sed -n 's/.*mean_volume: \(-*[0-9.]*\) dB.*/\1/p')
    ffmpeg -v error -y -ss "$2" -to "$3" -i "$in" -ac 1 -af "volume=$(awk "BEGIN{print -16 - ($mean)}")dB" -c:a libmp3lame -b:a 112k "$out/$4.mp3"
  }
  cut 020096 402.01 426.81 02A01-traction
  cut 020096 558.34 591.01 02A01-brake
  cut 020487 14.9 37.03 02A02-traction
  cut 020487 1158.39 1192.17 02A02-brake
  echo "wrote four older-stock cabin clips"
fi
