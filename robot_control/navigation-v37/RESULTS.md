# V3.7 · One fewer turn

The new planner asks one extra question after a failed exit. Once the next turn has finished braking, does the robot already have a clear route straight ahead?

In Galley B, both versions reached the same spot at 129.6 seconds. V3.6 requested another 155° left turn. V3.7 checked straight ahead and requested forward travel. That removed one 9.6 second spin. This was the only changed route in 65 matched pairs.

| Five-minute simulation | V3.6 | V3.7 |
| --- | ---: | ---: |
| Timer finishes | 48/48 | 48/48 |
| Mean floor traversed | 23.63% | 23.65% |
| Prolonged spins | 4 | 3 |
| Time spent in prolonged spins | 38.0 s | 28.4 s |
| Runs with sampled contact | 0 | 0 |

Both versions covered 49.54% in the separate hour-long run. A timer finish means the controller kept running. The uncovered floor still matters.

## How the controller handled bad input

The [fault study](https://github.com/minesoil/Argus_Vac_Main_Code/blob/ed6b7707d4ed5629eac00fc9a90b92dfe7129f33/robot_control/argus_avoidance/results/2026-12-27-v37/faults.csv) ran 432 short scenarios across V3.5, V3.6 and V3.7. Each scenario had an expected outcome before the run.

- 252 runs reached the timer. With a brief sensor gap the controller held its requests, waited for the queue to empty and assessed the route again.
- 72 runs ended with operator cancellation. No new request followed Stop.
- 108 runs ended in a sensor fault as expected. Missing the first scan prevented startup. A prolonged gap after startup reached the one-second deadline.

Try the [missing-scan lesson](../LEARN.md) to reproduce the difference between four and five missing scans. For a turn, run [the landing test](https://github.com/minesoil/Argus_Vac_Main_Code/blob/ed6b7707d4ed5629eac00fc9a90b92dfe7129f33/robot_control/argus_avoidance/tests/test_landing_v37.py) and look for `test_only_a_completed_turn_enables_forward_preference`. It interrupts one simulated turn while the request is still queued.

## What ran on the Pi

The first timing study used synthetic scans. Most V3.7 decisions were quick, but one recovery decision took 362.77 ms. The simulator schedules decisions every 200 ms. This measurement covers observation through the route check. It excludes physical sensing and braking.

The planner was measuring the same angles repeatedly. After [two geometry changes](https://github.com/minesoil/Argus_Vac_Main_Code/blob/71ec1eb4a18955350beea201edfde0c3e8eea5e5/robot_control/argus_avoidance/results/2026-12-27-v37/README.md), the slowest decision took 190.45, 190.93 and 191.81 ms in three repeats. All 342,825 decision rows across 195 simulations still matched. The slowest run left 8.19 ms in the simulated interval.

In a separate live check, the installed manual service supplied 32 distinct scans with all 72 sectors represented and eight camera frames. That sample establishes data availability during the check. The LiDAR display feed provides a rounded age and omits the exact start and end of acquisition. The camera has no verified floor scale. Neither feed confirms physical stopping.

### What changed overnight

Every live check below used the existing sensor feeds. The diagnostic software could read data and report `HOLD`. It could not command the wheels.

| Check | What arrived | What it means |
| --- | --- | --- |
| 27 December, low light | 117 fresh camera images, zero usable tracking pairs | Fresh timestamps alone cannot tell us whether an image has enough detail to track movement. |
| 27 December, laser scans | In a short run all 19 adjacent pairs matched. | The same view could be matched repeatedly. Travel distance remains unmeasured. |
| 28 December, brighter image | 79 images, 77 tracked pairs, one rejected pair | The camera could track image features again. The result is in pixels. |
| 28 December, 100 laser scans | 30 were complete. The other 70 all lacked sector 48. | The longest gap lasted seven scans. That direction remains unknown. |

The two sensors can fail independently. In the older recordings, sector 67 went missing. The newer sample lost sector 48. Those are scanner indices, each covering five degrees. The observations do not identify a physical cause.

### What the older recordings tell us

The Pi replayed the three earlier movement recordings through V3.3 with their original times. It had no independent wheel measurements. The controller refused to count any floor as covered.

| Recording | First issue | Final state |
| --- | --- | --- |
| move03 | The seventh scan could not be aligned with the preceding one. | FAULT_STOP |
| move04 | The second scan was incomplete. | FAULT_STOP |
| move05 | The reverse alignment check failed on the third scan. | FAULT_STOP |

These are V3.3 results. The [V3.2 field record](../progress/2026-12-20-v32.md) used different tracking rules. The original recordings remain private.

The [24 December handoff](../navigation-v31/HANDOFF-HOME-2026-12-24.md) records what was installed and tested at that time. The [motion record](../progress/2026-12-24-motion.md) distinguishes a zero-speed acknowledgement from measured braking on the floor.

[Full tables and commands](https://github.com/minesoil/Argus_Vac_Main_Code/blob/71ec1eb4a18955350beea201edfde0c3e8eea5e5/robot_control/argus_avoidance/results/2026-12-27-v37/README.md) · [Watch the V3.5 and V3.6 replays](../navigation-v36/RESULTS.md) · [Build timeline](../TIMELINE.md) · [Original pull requests](../INTEGRATION-HISTORY.md)
