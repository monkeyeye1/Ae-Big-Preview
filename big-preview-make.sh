#!/bin/sh
# Helper for Big Preview.jsx — runs in the background so After Effects never
# waits on it. Makes a preview PNG of one media file, fitted to the panel.
#
#   big-preview-make.sh <media file> <cache dir> <box width> <box height>
#
# Writes <cache dir>/fit_<W>x<H>.png when done (via a temp name, so the panel
# never picks up a half-written file). Gives up after 20s per step (e.g. a
# OneDrive file that won't download).

SRC="$1"; DIR="$2"; BW="$3"; BH="$4"
MASTER_PX=1600
OUT="$DIR/fit_${BW}x${BH}.png"
[ -f "$OUT" ] && exit 0
mkdir -p "$DIR" || exit 1

limit() { /usr/bin/perl -e 'alarm shift; exec @ARGV' 20 "$@"; }

MASTER="$DIR/master.png"
if [ ! -f "$MASTER" ]; then
    QL="$DIR/ql"; rm -rf "$QL"; mkdir -p "$QL"
    # Quick Look covers images, video, PSD, PDF, AI…
    limit /usr/bin/qlmanage -t -s $MASTER_PX -o "$QL" "$SRC" >/dev/null 2>&1
    P=$(ls "$QL"/*.png 2>/dev/null | head -1)
    if [ -z "$P" ] && [ -x /opt/homebrew/bin/ffmpeg ]; then
        # Fallback for video Quick Look can't read: grab a frame.
        limit /opt/homebrew/bin/ffmpeg -v error -y -ss 1 -i "$SRC" -frames:v 1 \
            -vf "scale='min($MASTER_PX,iw)':-2" "$QL/frame.png" >/dev/null 2>&1 ||
        limit /opt/homebrew/bin/ffmpeg -v error -y -i "$SRC" -frames:v 1 \
            -vf "scale='min($MASTER_PX,iw)':-2" "$QL/frame.png" >/dev/null 2>&1
        P=$(ls "$QL"/*.png 2>/dev/null | head -1)
    fi
    if [ -z "$P" ]; then touch "$DIR/failed"; rm -rf "$QL"; exit 1; fi
    mv "$P" "$MASTER.tmp" && mv "$MASTER.tmp" "$MASTER"
    rm -rf "$QL"
fi

# Fit inside the box, keeping the shape.
read W H <<EOF
$(/usr/bin/sips -g pixelWidth -g pixelHeight "$MASTER" | awk '/pixelWidth/{w=$2} /pixelHeight/{h=$2} END{print w, h}')
EOF
[ -z "$W" ] && { cp "$MASTER" "$OUT"; exit 0; }
N=$(awk -v w="$W" -v h="$H" -v bw="$BW" -v bh="$BH" 'BEGIN{s=bw/w; if (bh/h<s) s=bh/h; n=(w>h?w:h)*s; printf "%d", (n<1?1:n)}')
/usr/bin/sips -Z "$N" "$MASTER" --out "$OUT.tmp.png" >/dev/null 2>&1 && mv "$OUT.tmp.png" "$OUT" || cp "$MASTER" "$OUT"
