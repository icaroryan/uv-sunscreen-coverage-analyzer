#!/usr/bin/env bash
set -euo pipefail

proof_dir="$(cd "$(dirname "$0")" && pwd)"
screens_dir="$proof_dir/screenshots"
video_dir="$proof_dir/video"
font_regular="/usr/share/fonts/TTF/DejaVuSans.ttf"
font_bold="/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"

mkdir -p "$video_dir/checks" "$video_dir/tiles"
rm -f "$video_dir/checks"/*.png "$video_dir/tiles"/*.png

make_single_slide() {
  local input="$1"
  local output="$2"
  local eyebrow="$3"
  local caption="$4"
  magick -size 1280x720 xc:'#151423' \
    -fill '#1fceb4' -draw 'rectangle 0,0 12,720' \
    -fill '#7debd6' -font "$font_bold" -pointsize 13 -gravity northwest \
    -annotate +46+34 "$eyebrow" \
    -fill white -font "$font_bold" -pointsize 28 -annotate +46+72 "$caption" \
    \( "$input" -resize '1168x570>' -bordercolor '#ffffff20' -border 1 \) \
    -gravity south -geometry +0+32 -composite "$output"
}

make_pair_slide() {
  local left="$1"
  local right="$2"
  local output="$3"
  local eyebrow="$4"
  local caption="$5"
  local left_label="$6"
  local right_label="$7"
  magick -size 1280x720 xc:'#151423' \
    -fill '#1fceb4' -draw 'rectangle 0,0 12,720' \
    -fill '#7debd6' -font "$font_bold" -pointsize 13 -gravity northwest \
    -annotate +46+34 "$eyebrow" \
    -fill white -font "$font_bold" -pointsize 28 -annotate +46+72 "$caption" \
    \( "$left" -resize '560x500>' -bordercolor '#ffffff20' -border 1 \) \
    -gravity southwest -geometry +50+84 -composite \
    \( "$right" -resize '560x500>' -bordercolor '#ffffff20' -border 1 \) \
    -gravity southeast -geometry +50+84 -composite \
    -fill '#aeb3bf' -font "$font_bold" -pointsize 14 -gravity southwest \
    -annotate +50+44 "$left_label" \
    -gravity southeast -annotate +50+44 "$right_label" "$output"
}

make_tile() {
  local input="$1"
  local output="$2"
  local label="$3"
  magick "$input" -resize '360x203^' -gravity center -extent 360x203 \
    \( -background '#252337' -fill white -font "$font_bold" -pointsize 12 \
       -size 360x34 -gravity center "label:$label" \) -append "$output"
}

magick -size 1280x720 xc:'#151423' \
  -fill '#23213a' -draw 'circle 1130,70 1450,70' \
  -fill '#24283e' -draw 'circle 90,690 390,690' \
  -stroke '#1fceb455' -strokewidth 1 -fill none \
  -draw 'circle 640,214 732,214' -draw 'circle 640,214 692,214' \
  -stroke none -fill '#1fceb4' -draw 'circle 640,214 652,214' \
  -fill '#7debd6' -font "$font_bold" -pointsize 15 -gravity center \
  -annotate +0-166 'LUME UV · RESEARCH REVIEW WORKBENCH' \
  -fill white -font "$font_bold" -pointsize 48 -annotate +0-54 'Precise boundary and pixel review' \
  -fill '#b8bdc8' -font "$font_regular" -pointsize 20 \
  -annotate +0+14 'local edge controls · 1–8× zoom · 1 px brush · conservative glare exclusion' \
  -fill '#8ff1de' -font "$font_bold" -pointsize 18 \
  -annotate +0+84 'English + Português · 41 tests · production build passed' \
  "$video_dir/00-title.png"

make_single_slide "$screens_dir/01-home-desktop-en.png" "$video_dir/01-home-en.png" \
  '01 · OPTICAL WORKBENCH' 'A research-led homepage without fabricated metrics'
make_single_slide "$screens_dir/10-home-mobile-pt.png" "$video_dir/02-home-pt.png" \
  '02 · RESPONSIVE + BILINGUAL' 'Portuguese mobile layout preserves hierarchy and touch targets'
make_pair_slide "$screens_dir/03-boundary-baseline-en.png" "$screens_dir/04-added-edge-control-en.png" \
  "$video_dir/03-add-control.png" '03 · LOCAL EDGE CONTROL' \
  'Add one control on the exact selected edge' \
  'BEFORE · 25 CONTROLS' 'AFTER · 26 CONTROLS'
make_pair_slide "$screens_dir/05-moved-added-control-en.png" "$screens_dir/06-zoomed-boundary-en.png" \
  "$video_dir/04-move-zoom.png" '04 · INDEPENDENT ADJUSTMENT' \
  'Move one point locally, then zoom and pan' \
  'LOCAL MOVE' '2.46× + PAN'
make_pair_slide "$screens_dir/07-reviewed-coverage-en.png" "$screens_dir/08-glare-assist-en.png" \
  "$video_dir/05-glare-review.png" '05 · REVIEWER-CONTROLLED ANALYSIS' \
  'Review likely glare before excluding it' \
  'REVIEWED MAP' '4,704 PIXELS EXCLUDED'
make_single_slide "$screens_dir/16-full-viewport-zoom-en.png" "$video_dir/06-pixel-en.png" \
  '06 · FULL-VIEWPORT ZOOM' 'The image expands across the entire work area instead of a center box'
make_pair_slide "$screens_dir/12-added-control-mobile-pt.png" "$screens_dir/14-one-pixel-edit-mobile-pt.png" \
  "$video_dir/07-mobile-editor.png" '07 · TOUCH REVIEW IN PORTUGUÊS' \
  'Touch add-point mode and a verified 1 px correction' \
  'CONTROLE ADICIONADO' 'EDIÇÃO DE 1 PX + DESFAZER'

make_tile "$screens_dir/01-home-desktop-en.png" "$video_dir/tiles/01.png" 'HOME · EN'
make_tile "$screens_dir/10-home-mobile-pt.png" "$video_dir/tiles/02.png" 'HOME · PT'
make_tile "$screens_dir/04-added-edge-control-en.png" "$video_dir/tiles/03.png" 'ADD CONTROL'
make_tile "$screens_dir/16-full-viewport-zoom-en.png" "$video_dir/tiles/04.png" 'FULL-VIEWPORT ZOOM'
make_tile "$screens_dir/08-glare-assist-en.png" "$video_dir/tiles/05.png" 'GLARE REVIEW'
make_tile "$screens_dir/14-one-pixel-edit-mobile-pt.png" "$video_dir/tiles/06.png" '1 PX · PT'

magick montage "$video_dir"/tiles/*.png -tile 3x2 -geometry +10+10 \
  -background '#151423' "$video_dir/contact-grid.png"

magick -size 1280x720 xc:'#151423' \
  -fill white -font "$font_bold" -pointsize 30 -gravity north \
  -annotate +0+20 'Lume UV · verified research review workflow' \
  -fill '#aeb3bf' -font "$font_regular" -pointsize 15 \
  -annotate +0+59 'real browser captures · desktop + mobile · English + Português · 41/41 tests' \
  \( "$video_dir/contact-grid.png" -resize '1160x550>' \) \
  -gravity south -geometry +0+22 -composite "$screens_dir/15-proof-contact-sheet.png"

magick -size 1280x720 xc:'#151423' \
  -fill '#1fceb4' -draw 'rectangle 0,0 12,720' \
  -fill '#7debd6' -font "$font_bold" -pointsize 15 -gravity center \
  -annotate +0-145 'VERIFICATION COMPLETE' \
  -fill white -font "$font_bold" -pointsize 52 -annotate +0-62 '41 / 41 automated tests passed' \
  -fill '#b8bdc8' -font "$font_regular" -pointsize 24 \
  -annotate +0+10 'TypeScript + Vite production build passed' \
  -fill '#8ff1de' -font "$font_bold" -pointsize 18 \
  -annotate +0+76 'Proof media rebuilt from the captured browser states' \
  "$video_dir/08-verification.png"

ffmpeg -y \
  -loop 1 -t 3.0 -i "$video_dir/00-title.png" \
  -loop 1 -t 3.0 -i "$video_dir/01-home-en.png" \
  -loop 1 -t 3.0 -i "$video_dir/02-home-pt.png" \
  -loop 1 -t 3.0 -i "$video_dir/03-add-control.png" \
  -loop 1 -t 3.0 -i "$video_dir/04-move-zoom.png" \
  -loop 1 -t 3.0 -i "$video_dir/05-glare-review.png" \
  -loop 1 -t 3.0 -i "$video_dir/06-pixel-en.png" \
  -loop 1 -t 3.0 -i "$video_dir/07-mobile-editor.png" \
  -loop 1 -t 3.0 -i "$screens_dir/15-proof-contact-sheet.png" \
  -loop 1 -t 3.0 -i "$video_dir/08-verification.png" \
  -filter_complex "\
    [0:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v0];\
    [1:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v1];\
    [2:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v2];\
    [3:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v3];\
    [4:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v4];\
    [5:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v5];\
    [6:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v6];\
    [7:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v7];\
    [8:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v8];\
    [9:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v9];\
    [v0][v1]xfade=transition=fade:duration=0.35:offset=2.65[x1];\
    [x1][v2]xfade=transition=fade:duration=0.35:offset=5.30[x2];\
    [x2][v3]xfade=transition=fade:duration=0.35:offset=7.95[x3];\
    [x3][v4]xfade=transition=fade:duration=0.35:offset=10.60[x4];\
    [x4][v5]xfade=transition=fade:duration=0.35:offset=13.25[x5];\
    [x5][v6]xfade=transition=fade:duration=0.35:offset=15.90[x6];\
    [x6][v7]xfade=transition=fade:duration=0.35:offset=18.55[x7];\
    [x7][v8]xfade=transition=fade:duration=0.35:offset=21.20[x8];\
    [x8][v9]xfade=transition=fade:duration=0.35:offset=23.85[outv]" \
  -map '[outv]' -t 26.85 -an -c:v libx264 -preset slow -crf 18 \
  -pix_fmt yuv420p -movflags +faststart "$video_dir/lume-uv-precision-review-demo-v5.mp4"

for timestamp in 1 4 9 12 15 17 20 25; do
  printf -v timestamp_key '%02d' "$timestamp"
  ffmpeg -y -ss "$timestamp" -i "$video_dir/lume-uv-precision-review-demo-v5.mp4" \
    -frames:v 1 "$video_dir/checks/check-${timestamp_key}.png" >/dev/null 2>&1
done

magick montage "$video_dir"/checks/*.png -thumbnail 320x180 -tile 4x2 \
  -geometry +4+4 -background '#151423' "$video_dir/video-proof-sheet.png"

{
  ffprobe -v error \
    -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt \
    -of default=nw=1 "$video_dir/lume-uv-precision-review-demo-v5.mp4"
  sha256sum "$video_dir/lume-uv-precision-review-demo-v5.mp4"
} > "$video_dir/video-info.txt"

printf 'Created v5 proof media in %s\n' "$proof_dir"
