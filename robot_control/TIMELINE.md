# Argus Vac build timeline

Use the dated records to find the right hardware and software for each milestone. A powered trial records what happened on the floor. A simulation compares algorithms under repeatable conditions. A stationary test can check a sensor or communications without proving that the robot can stop under load.

## Sensor and first drive

| Date in 2026 | Evidence | What changed |
| --- | --- | --- |
| [14 November](progress/2026-11-14-c1-laptop-bench-test.md) | Bench | The laptop received 4,584 valid LiDAR nodes in three seconds. The scanner responded to Stop. Distance accuracy remained open. |
| [22 November](progress/2026-11-22-wall-follow-demo.md) | Powered | The phone started an eight-second right-wall trial beside boxes. The video shows a slow crawl and a stop. The gap to the wall increased. |
| [16 December](progress/2026-12-16-navigation.md) | Powered | Both corner trials ended before the turn. One lost the short wall and the other stopped at the mapped clearance check. |

## Navigation versions

| Date in 2026 | Version | Result and limitation |
| --- | --- | --- |
| [19 December](navigation-v2/RESULTS.md) | V2 to V2.2 | Delay and loop recovery experiments compared timed finishes with repeat visits. V2.2 reached the timer in 45 of 48 simulations. |
| [19 December](navigation-v3/RESULTS.md) | V3 alpha | A local map guided edge passes and lanes. It still missed floor near walls. |
| [19 December](navigation-v31/RESULTS.md) | V3.1 | Wall registration improved the pose estimate in some rooms. Three combined-stress galley runs ended early. The [first stationary check](navigation-v31/FLOOR-CHECK.md) reported blocked. |
| [20 December](progress/2026-12-20-v32.md) | V3.2 | Replay estimated 113 mm of travel for a reported 150 mm roll. Two later recordings lost tracking. |
| [23 December](https://github.com/minesoil/Argus_Vac_Main_Code/blob/5dc8a577a627d3394e69704f54b973139459d8fa/robot_control/argus_avoidance/results/2026-12-23-v35/README.md) | V3.4 and V3.5 | In simulation, prolonged spins fell from 20 to two. Mean coverage also fell from 25.40% to 23.20%. |
| [24 December](progress/2026-12-24-argus-direct.md) | V3.3 manual | The Orange Pi now sends manual requests directly to the Mega over USB. The previous ESP32 command path remains in the archive. |
| [26 December](navigation-v36/RESULTS.md) | V3.6 | All 48 five-minute simulations reached the timer. Four prolonged spins remained. Two matched videos show where coverage improved and where it fell. |
| [27 December](navigation-v37/RESULTS.md) | V3.7 | After a completed turn, checking an already-clear forward exit removed one prolonged spin. Only one route changed in 65 simulation pairs. |
| [28 December](INTEGRATION-HISTORY.md) | Review history | The code and manual histories include all ten reviewed revisions. Live LiDAR matching and the older recording replays ran separately from the manual controller. |
| [28 December](progress/2026-12-28-passive-sensor-check.md) | Passive sensor check | The Pi reported which LiDAR sweeps and camera images could be used. The offline registration comparison tested two fits separately. |

The version numbers describe parallel experiments. Manual V3.3 and the later simulated planners serve different purposes. When reading old wiring notes, check which motor driver the drawing names. The older A4988 drawings belong to an earlier build. The current build uses TB6600 drivers.

## Which handoff goes with the robot?

Open the [24 December home handoff](https://github.com/minesoil/Argus.vac-manual/pull/7/changes/532cb7a04753c019237fc4c33837dc17ed95973d) together with its [pinned code tree](https://github.com/astra-openclaw/Argus_Vac_Main_Code/tree/131f9b81d0e6f06f30abad943a199a06e61c7aea/robot_control/argus_avoidance). Five zero-speed messages were acknowledged. That checked the communications path. Loaded stopping and camera-to-floor calibration remain open.

On 26 December, a separate Orange Pi test folder ran the same 21 focused V3.6 tests as the workstation. After the [malformed-scan fix](https://github.com/minesoil/Argus_Vac_Main_Code/commit/e9f02dd0c20f46964e26942d4b0cd0afcbe9021b), 28 focused tests passed on the Pi with synthetic inputs. The installed controller was left alone.

[Try the missing-scan lesson](LEARN.md) · [Browse the dated progress records](PROJECT-STATUS.md)
