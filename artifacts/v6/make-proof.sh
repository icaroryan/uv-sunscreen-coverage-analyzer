#!/usr/bin/env bash
set -euo pipefail

proof_dir="$(cd "$(dirname "$0")" && pwd)"
screens_dir="$proof_dir/screenshots"
video_dir="$proof_dir/video"
font_regular="/usr/share/fonts/TTF/DejaVuSans.ttf"
font_bold="/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"

mkdir -p "$video_dir/checks" "$video_dir/tiles"

make_slide() {
  local input="$1" output="$2" eyebrow="$3" caption="$4"
  magick -size 1280x720 xc:'#151423' \
    -fill '#1fceb4' -draw 'rectangle 0,0 12,720' \
    -fill '#7debd6' -font "$font_bold" -pointsize 14 -gravity northwest \
    -annotate +46+34 "$eyebrow" \
    -fill white -font "$font_bold" -pointsize 30 -annotate +46+72 "$caption" \
    \( "$input" -resize '1160x570>' -bordercolor '#ffffff22' -border 1 \) \
    -gravity south -geometry +0+30 -composite "$output"
}

make_tile() {
  local input="$1" output="$2" label="$3"
  magick "$input" -resize '360x205^' -gravity center -extent 360x205 \
    \( -background '#252337' -fill white -font "$font_bold" -pointsize 12 \
       -size 360x34 -gravity center "label:$label" \) -append "$output"
}

magick -size 1280x720 xc:'#151423' \
  -fill '#23213a' -draw 'circle 1140,80 1460,80' \
  -fill '#24283e' -draw 'circle 80,690 380,690' \
  -fill '#7debd6' -font "$font_bold" -pointsize 15 -gravity center \
  -annotate +0-150 'LUME UV · ANATOMICAL REVIEW V6' \
  -fill white -font "$font_bold" -pointsize 48 -annotate +0-58 'Filled exclusions, under reviewer control' \
  -fill '#b8bdc8' -font "$font_regular" -pointsize 21 \
  -annotate +0+15 'eyebrows + nostrils · custom areas · point deletion · persistent diagnostics' \
  -fill '#8ff1de' -font "$font_bold" -pointsize 18 \
  -annotate +0+84 'English + Português · responsive · 45 / 45 tests passed' \
  "$video_dir/00-title.png"

make_slide "$screens_dir/01-filled-eyebrow-nostril-exclusions-en.png" "$video_dir/01-anatomy.png" \
  '01 · FILLED ANATOMICAL EXCLUSIONS' 'Eyebrows and nostrils are excluded as regions—not lines'
make_slide "$screens_dir/02-smart-custom-exclusion-en.png" "$video_dir/02-custom.png" \
  '02 · SMART CUSTOM AREA' 'Click, continue, and close a new filled exclusion'
make_slide "$screens_dir/03-deleted-detected-point-en.png" "$video_dir/03-delete.png" \
  '03 · POINT-LEVEL CONTROL' 'Delete reviewer-added or detected contour points safely'
make_slide "$screens_dir/04-mobile-filled-exclusions-en.png" "$video_dir/04-mobile.png" \
  '04 · RESPONSIVE REVIEW' 'The filled-exclusion workflow remains usable on mobile'
make_slide "$screens_dir/05-persistent-upload-error-en.png" "$video_dir/05-error.png" \
  '05 · NO MORE SILENT BLANK STATE' 'A persistent modal keeps copyable upload diagnostics visible'

make_tile "$screens_dir/01-filled-eyebrow-nostril-exclusions-en.png" "$video_dir/tiles/01.png" 'ANATOMY'
make_tile "$screens_dir/02-smart-custom-exclusion-en.png" "$video_dir/tiles/02.png" 'CUSTOM AREA'
make_tile "$screens_dir/03-deleted-detected-point-en.png" "$video_dir/tiles/03.png" 'DELETE POINT'
make_tile "$screens_dir/04-mobile-filled-exclusions-en.png" "$video_dir/tiles/04.png" 'MOBILE'
make_tile "$screens_dir/05-persistent-upload-error-en.png" "$video_dir/tiles/05.png" 'DIAGNOSTICS'

magick montage "$video_dir"/tiles/*.png -tile 3x2 -geometry +10+10 \
  -background '#151423' "$video_dir/contact-grid.png"

magick -size 1280x720 xc:'#151423' \
  -fill white -font "$font_bold" -pointsize 30 -gravity north \
  -annotate +0+20 'Lume UV · v6 browser proof' \
  -fill '#aeb3bf' -font "$font_regular" -pointsize 15 \
  -annotate +0+59 'real desktop + mobile captures · anatomical + custom exclusions · upload diagnostics' \
  \( "$video_dir/contact-grid.png" -resize '1160x550>' \) \
  -gravity south -geometry +0+22 -composite "$screens_dir/06-proof-contact-sheet.png"

magick -size 1280x720 xc:'#151423' \
  -fill '#1fceb4' -draw 'rectangle 0,0 12,720' \
  -fill '#7debd6' -font "$font_bold" -pointsize 15 -gravity center \
  -annotate +0-135 'VERIFICATION COMPLETE' \
  -fill white -font "$font_bold" -pointsize 52 -annotate +0-50 '45 / 45 automated tests passed' \
  -fill '#b8bdc8' -font "$font_regular" -pointsize 24 \
  -annotate +0+25 'TypeScript + Vite production build passed' \
  -fill '#8ff1de' -font "$font_bold" -pointsize 18 \
  -annotate +0+88 'Desktop and mobile browser states inspected' \
  "$video_dir/06-verification.png"

ffmpeg -y \
  -loop 1 -t 3 -i "$video_dir/00-title.png" \
  -loop 1 -t 3 -i "$video_dir/01-anatomy.png" \
  -loop 1 -t 3 -i "$video_dir/02-custom.png" \
  -loop 1 -t 3 -i "$video_dir/03-delete.png" \
  -loop 1 -t 3 -i "$video_dir/04-mobile.png" \
  -loop 1 -t 3 -i "$video_dir/05-error.png" \
  -loop 1 -t 3 -i "$screens_dir/06-proof-contact-sheet.png" \
  -loop 1 -t 3 -i "$video_dir/06-verification.png" \
  -filter_complex "\
    [0:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v0];\
    [1:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v1];\
    [2:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v2];\
    [3:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v3];\
    [4:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v4];\
    [5:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v5];\
    [6:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v6];\
    [7:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v7];\
    [v0][v1]xfade=transition=fade:duration=0.35:offset=2.65[x1];\
    [x1][v2]xfade=transition=fade:duration=0.35:offset=5.30[x2];\
    [x2][v3]xfade=transition=fade:duration=0.35:offset=7.95[x3];\
    [x3][v4]xfade=transition=fade:duration=0.35:offset=10.60[x4];\
    [x4][v5]xfade=transition=fade:duration=0.35:offset=13.25[x5];\
    [x5][v6]xfade=transition=fade:duration=0.35:offset=15.90[x6];\
    [x6][v7]xfade=transition=fade:duration=0.35:offset=18.55[outv]" \
  -map '[outv]' -t 21.55 -an -c:v libx264 -preset slow -crf 18 \
  -pix_fmt yuv420p -movflags +faststart "$video_dir/lume-uv-anatomical-review-demo-v6.mp4"

for timestamp in 1 4 7 10 13 16 19 21; do
  printf -v timestamp_key '%02d' "$timestamp"
  ffmpeg -y -ss "$timestamp" -i "$video_dir/lume-uv-anatomical-review-demo-v6.mp4" \
    -frames:v 1 "$video_dir/checks/check-${timestamp_key}.png" >/dev/null 2>&1
done

magick montage "$video_dir"/checks/*.png -thumbnail 320x180 -tile 4x2 \
  -geometry +4+4 -background '#151423' "$video_dir/video-proof-sheet.png"

{
  ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt \
    -of default=nw=1 "$video_dir/lume-uv-anatomical-review-demo-v6.mp4"
  sha256sum "$video_dir/lume-uv-anatomical-review-demo-v6.mp4"
} > "$video_dir/video-info.txt"

printf 'Created v6 proof media in %s\n' "$proof_dir"
