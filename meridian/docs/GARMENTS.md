# Garment canvases (cm)
You draw on flat canvases, one per panel. Origin top-left, x right, y down, in cm; multiply by `pp` for pixels. `python3 studio.py flat <g>/<h> --guides` draws a 10 cm grid over your art. Pattern charts: `garments/<id>/flat.png`.
- **front** canvas is seen from the front: canvas LEFT is the wearer's RIGHT side. **back** canvas is seen from behind, so lettering reads normally on both.
- Tops: front/back panels include the sleeves in one piece. The seam between front and back runs along shoulder, sleeve top, underarm and sides, so art that touches those edges should be planned to meet the other panel at the same height.
- What a person facing you really sees: roughly the middle 70% of the body width; the outer 15% each side wraps round. Shoulders above the neck line tilt away. Best chest centre is 18-24 cm below the neck; best back print zone starts 9-12 cm below the back neck.
- Anything outside the outline is cut away. Bleed 1 cm past an edge when art should run off it.
- `st.spec(gid)['landmarks'][panel]` holds all of this as numbers; `st.outline(gid,panel,pp)` and `st.zone(gid,panel,'sleeves'|'yoke'|'pocket'|'collar'|'placket'|'waistband'|'cuffs'|'trim',pp)` give masks.




## essential-tee
- **front** canvas_cm [79.2, 80.9]; centre_x 39.6; neck_edge_y 10.0; neck_body_y 11.9; hem_y 79.1; body_x [13.1, 66.1]; cuff_centres_left_right [[6.7, 25.7], [72.5, 25.7]]; cuff_width 17.0; sleeve_angle_from_vertical 48
- **back** canvas_cm [79.2, 79.1]; centre_x 39.6; neck_edge_y 3.2; neck_body_y 5.1; hem_y 77.9; body_x [13.1, 66.1]; cuff_centres_left_right [[6.7, 25.7], [72.5, 25.7]]; cuff_width 17.0; sleeve_angle_from_vertical 48

## youth-tee
- **front** canvas_cm [84.0, 72.8]; centre_x 42.0; neck_edge_y 9.0; neck_body_y 11.1; hem_y 71.2; body_x [15.0, 69.0]; cuff_centres_left_right [[7.3, 27.8], [76.7, 27.8]]; cuff_width 18.6; sleeve_angle_from_vertical 47
- **back** canvas_cm [84.0, 71.0]; centre_x 42.0; neck_edge_y 3.0; neck_body_y 5.1; hem_y 70.0; body_x [15.0, 69.0]; cuff_centres_left_right [[7.3, 27.8], [76.7, 27.8]]; cuff_width 18.6; sleeve_angle_from_vertical 47

## walking-tee
- **front** canvas_cm [103.0, 81.8]; centre_x 51.5; neck_edge_y 10.2; neck_body_y 12.8; hem_y 80.2; body_x [20.0, 83.0]; cuff_centres_left_right [[9.3, 35.5], [93.7, 35.5]]; cuff_width 23.0; sleeve_angle_from_vertical 44
- **back** canvas_cm [103.0, 80.0]; centre_x 51.5; neck_edge_y 3.4; neck_body_y 6.0; hem_y 79.0; body_x [20.0, 83.0]; cuff_centres_left_right [[9.3, 35.5], [93.7, 35.5]]; cuff_width 23.0; sleeve_angle_from_vertical 44

## oversized-tee
- **front** canvas_cm [104.0, 83.8]; centre_x 52.0; neck_edge_y 10.2; neck_body_y 12.8; hem_y 82.2; body_x [19.5, 84.5]; cuff_centres_left_right [[9.3, 35.3], [94.7, 35.3]]; cuff_width 23.5; sleeve_angle_from_vertical 45
- **back** canvas_cm [104.0, 82.0]; centre_x 52.0; neck_edge_y 3.4; neck_body_y 6.0; hem_y 81.0; body_x [19.5, 84.5]; cuff_centres_left_right [[9.3, 35.3], [94.7, 35.3]]; cuff_width 23.5; sleeve_angle_from_vertical 45

## cotton-shorts
- **front** canvas_cm [81.1, 53.3]; centre_x 40.5; waist_y 1.0; waistband_bottom_y 5.6; crotch [40.5, 32.5]; hem_y 51.9; leg_hem_centres_x [20.7, 60.4]; leg_width_at_hem 36.5
- **back** canvas_cm [81.1, 53.3]; centre_x 40.5; waist_y 1.0; waistband_bottom_y 5.6; crotch [40.5, 32.5]; hem_y 51.9; leg_hem_centres_x [20.7, 60.4]; leg_width_at_hem 36.5

## wide-leg-pants
- **front** canvas_cm [75.0, 109.0]; centre_x 37.5; waist_y 1.0; waistband_bottom_y 5.4; crotch [37.5, 34.0]; hem_y 108.0; leg_hem_centres_x [20.9, 54.1]; leg_width_at_hem 30.0
- **back** canvas_cm [75.0, 109.0]; centre_x 37.5; waist_y 1.0; waistband_bottom_y 5.4; crotch [37.5, 34.0]; hem_y 108.0; leg_hem_centres_x [20.9, 54.1]; leg_width_at_hem 30.0

## wide-leg-unisex
- **front** canvas_cm [77.0, 109.0]; centre_x 38.5; waist_y 1.0; waistband_bottom_y 5.6; crotch [38.5, 34.0]; hem_y 108.0; leg_hem_centres_x [19.0, 58.0]; leg_width_at_hem 23.5
- **back** canvas_cm [77.0, 109.0]; centre_x 38.5; waist_y 1.0; waistband_bottom_y 5.6; crotch [38.5, 34.0]; hem_y 108.0; leg_hem_centres_x [19.0, 58.0]; leg_width_at_hem 23.5

## basketball-jersey
- **front** canvas_cm [64.0, 85.6]; centre_x 32.0; neck_edge_y 16.0; neck_body_y 18.2; hem_y 84.1; body_x [3.5, 60.5]
- **back** canvas_cm [64.0, 84.0]; centre_x 32.0; neck_edge_y 4.4; neck_body_y 6.6; hem_y 83.0; body_x [3.5, 60.5]

## football-jersey
- **front** canvas_cm [108.4, 83.8]; centre_x 54.2; neck_edge_y 15.5; neck_body_y 17.9; hem_y 82.2; body_x [21.2, 87.2]; cuff_centres_left_right [[8.8, 35.9], [99.6, 35.9]]; cuff_width 22.5; sleeve_angle_from_vertical 46; yoke_seam_y 21.5
- **back** canvas_cm [108.4, 82.0]; centre_x 54.2; neck_edge_y 3.4; neck_body_y 5.8; hem_y 81.0; body_x [21.2, 87.2]; cuff_centres_left_right [[8.8, 35.9], [99.6, 35.9]]; cuff_width 22.5; sleeve_angle_from_vertical 46; yoke_seam_y 18.5

## sweatshirt
- **front** canvas_cm [155.4, 75.0]; centre_x 77.7; neck_edge_y 9.0; neck_body_y 11.4; hem_y 74.0; body_x [45.7, 109.7]; rib_top_y 67.5; cuff_centres_left_right [[5.9, 57.7], [149.5, 57.7]]; cuff_width 14.5; sleeve_angle_from_vertical 48
- **back** canvas_cm [155.4, 75.0]; centre_x 77.7; neck_edge_y 3.0; neck_body_y 5.4; hem_y 74.0; body_x [45.7, 109.7]; rib_top_y 67.5; cuff_centres_left_right [[5.9, 57.7], [149.5, 57.7]]; cuff_width 14.5; sleeve_angle_from_vertical 48

## hoodie
- **front** canvas_cm [160.0, 73.0]; centre_x 80.0; neck_edge_y 10.0; neck_body_y 10.0; hem_y 72.0; body_x [45.0, 115.0]; rib_top_y 66.0; cuff_centres_left_right [[6.2, 58.1], [153.8, 58.1]]; cuff_width 15.5; sleeve_angle_from_vertical 48; pocket_polygon [[61.5, 65.0], [98.5, 65.0], [98.5, 58.0], [91.5, 45.5], [68.5, 45.5], [61.5, 58.0]]
- **back** canvas_cm [160.0, 73.0]; centre_x 80.0; neck_edge_y 3.4; neck_body_y 3.4; hem_y 72.0; body_x [45.0, 115.0]; rib_top_y 66.0; cuff_centres_left_right [[6.2, 58.1], [153.8, 58.1]]; cuff_width 15.5; sleeve_angle_from_vertical 48
- **hoodR** canvas_cm [30.1, 36.6]; centre_x 15.0; note "side of hood; face opening edge at left of canvas, neck seam at bottom"
- **hoodL** canvas_cm [30.1, 36.6]; centre_x 15.0; note "side of hood; face opening edge at right of canvas, neck seam at bottom"

## oversized-hoodie
- **front** canvas_cm [164.0, 78.0]; centre_x 82.0; neck_edge_y 10.0; neck_body_y 10.0; hem_y 77.0; body_x [48.5, 115.5]; rib_top_y 70.5; cuff_centres_left_right [[6.0, 60.6], [158.0, 60.6]]; cuff_width 15.0; sleeve_angle_from_vertical 48; pocket_polygon [[64.0, 70.0], [100.0, 70.0], [100.0, 62.5], [94.0, 49.0], [70.0, 49.0], [64.0, 62.5]]
- **back** canvas_cm [164.0, 78.0]; centre_x 82.0; neck_edge_y 3.4; neck_body_y 3.4; hem_y 77.0; body_x [48.5, 115.5]; rib_top_y 70.5; cuff_centres_left_right [[6.0, 60.6], [158.0, 60.6]]; cuff_width 15.0; sleeve_angle_from_vertical 48
- **hoodR** canvas_cm [28.9, 39.1]; centre_x 14.5; note "side of hood; face opening edge at left of canvas, neck seam at bottom"
- **hoodL** canvas_cm [28.9, 39.1]; centre_x 14.5; note "side of hood; face opening edge at right of canvas, neck seam at bottom"

## button-up
- **front** canvas_cm [104.0, 83.8]; centre_x 52.0; neck_edge_y 18.5; neck_body_y 18.5; hem_y 82.2; body_x [20.5, 83.5]; cuff_centres_left_right [[8.5, 37.0], [95.5, 37.0]]; cuff_width 20.5; sleeve_angle_from_vertical 43; button_y [20.7, 31.1, 41.5, 51.9, 62.3, 72.7]; placket_x [50.3, 53.7]
- **back** canvas_cm [104.0, 82.0]; centre_x 52.0; neck_edge_y 3.2; neck_body_y 3.2; hem_y 81.0; body_x [20.5, 83.5]; cuff_centres_left_right [[8.5, 37.0], [95.5, 37.0]]; cuff_width 20.5; sleeve_angle_from_vertical 43