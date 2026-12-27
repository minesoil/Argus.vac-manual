# V3.6 · What changed after the turn?

On the same scan in Galley B, the two planners turned in opposite directions. V3.5 stopped 13.4 seconds before the timer. V3.6 found room to continue. In the office, the earlier planner covered more floor.

## Watch the two simulations

| Replay | Watch for |
| --- | --- |
| [Galley B · the recovered run](replays/galley-b.mp4) | At 274.2 s, blue requests 176° left and amber requests 175° right. The blue panel freezes at its final position. |
| [Office A · the coverage loss](replays/office-a.mp4) | At 11.2 s, both request a right turn. Blue chooses 45° and amber chooses 30°. Both reach the timer. Amber makes eight more turns and covers 6.64 percentage points less floor. |

Both simulations delay each request by 0.4 s. Watch the direction arrow just after the label changes.

![Galley B axle paths from the shared approach to the final turn](galley-comparison.svg)

The diagrams use the simulated axle positions. The planner sees sensor readings and estimated motion. Only the evaluator sees the actual room layout and path.

## Why a few degrees matter

After a failed departure, V3.6 checks a possible exit every five degrees. It also estimates how much space would remain if the turn landed one scan bin to either side. In the galley, the selected heading increased the projected pivot reserve from 2.28 mm to 13.28 mm. That estimate helps choose a heading. A fresh scan must still clear the next movement.

## All 48 matched trials

| Measure | V3.5 | V3.6 |
| --- | ---: | ---: |
| Five-minute timer finishes | 47/48 | 48/48 |
| Mean floor traversed | 23.20% | 23.63% |
| Mean repeat entries | 50.32% | 49.68% |
| Prolonged spins | 2 | 4 |
| Longest spin | 17.2 s | 10.0 s |
| Runs with sampled contact | 0 | 0 |

Every pair uses the same layout and noise seed under the same conditions. Six layouts, two seeds and four conditions produce 48 pairs. Ten pairs gained coverage, four lost it and 34 stayed the same. A prolonged spin means at least three turns over eight seconds or more before the axle moves 12 cm from where the episode began.

The coverage score counts floor crossed by a 16 cm reference strip. It does not measure pickup. In a separate hour-long Alcove A simulation, coverage slipped from 49.75% to 49.54%. The timed runs leave room for better route choices.

[Open the matched rows](https://github.com/minesoil/Argus_Vac_Main_Code/blob/0ce7bfa904b73236bfc471072789e08295b3d898/robot_control/argus_avoidance/results/2026-12-26-v36/standard.csv) · [Reproduce the comparison](https://github.com/minesoil/Argus_Vac_Main_Code/blob/0ce7bfa904b73236bfc471072789e08295b3d898/robot_control/argus_avoidance/results/2026-12-26-v36/README.md)

## What the robot has done

These runs used synthetic LiDAR, wheel slip and command delay. The Pi ran the focused Python tests in an isolated folder. Nobody drove the robot for this comparison. Physical braking and obstacle protection still need supervised verification.

[Try the coding exercise](../LEARN.md) · [Follow the build timeline](../TIMELINE.md)
