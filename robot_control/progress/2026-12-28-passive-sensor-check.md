# 28 December 2026 · Passive sensor check

The check reads the Orange Pi’s existing LiDAR and camera feeds and returns `HOLD`. The diagnostic has no wheel command. Its report cannot verify motor power, the state of the separate manual controller, or physical stopping.

## Run the passive check

On the project Pi, the checked archive is in `~/argus/v3-test`. It uses that directory’s Python environment with NumPy and OpenCV and the existing local HTTPS certificate. Keep the certificate on the Pi.

```sh
cd ~/argus/v3-test && .venv/bin/python -IB check-5f64daa0.pyz --cert ../manual33/private/server.crt
```

The Pi and Windows builds from [code revision 9ca4726](https://github.com/minesoil/Argus_Vac_Main_Code/commit/9ca4726f355903b4997981197f5f77c5af740ac7) produced the same SHA-256 digest.

```text
5f64daa0fdd900e9c03d1093decaf2609e2167675bb040b7137d497ac42efb5d
```

The command samples geometry, registration, and the camera in three separate windows, in that order. The total observation budget is five seconds. Interpreter startup and calculations can add time. See the [pinned passive check code guide](https://github.com/minesoil/Argus_Vac_Main_Code/blob/9ca4726f355903b4997981197f5f77c5af740ac7/robot_control/argus_avoidance/PASSIVE-CHECKS.md) for the counters and build instructions.

## What the two checks observed

| Taipei time | Geometry | Registration | Camera |
| --- | --- | --- | --- |
| 06:31 | 12 of 12 sweeps complete | 11 matched pairs from 12 observations | 60 fresh images, median lower-strip brightness 3/255, and 0 of 59 pairs tracked |
| 11:20 | 11 of 12 sweeps complete. Sector 71 had no valid return in one sweep. | In 12 attempts, 5 pairs matched and 4 frames started references. There was 1 duplicate, 1 sequence gap and 1 expired reference. | 54 images observed, 51 pairs tracked and 3 initial frames. Median lower-strip brightness was 198/255. |

A complete sweep has a valid return in each of 72 five-degree sectors. A missing sector leaves that direction unknown. A registration reference starts a new comparison. A matched pair means two fresh, consecutive scans aligned in both directions. The samples use separate windows, so a count from one column cannot explain a count in another. The camera can provide fresh images without enough visible features to track. Its tracking is measured in pixels.

### What the camera could measure at 11:22

Five fresh frames showed features in all eight parts of the lower image area. The Pi compared shifted crops from those images. It recovered all 20 artificial shifts of one or two pixels with a largest error of 0.020 pixels. This exercise measures image tracking on the same frames. It cannot establish how far the robot travelled.

None of those frames showed a complete checkerboard or a usable strip at the previous ruler position. There was no reliable way to convert pixels to floor distance. Calibration stayed unchanged.

Raw captures remain private. The [earlier Pi field record](../navigation-v37/RESULTS.md#what-changed-overnight) documents different light and LiDAR conditions. The [original 24 December home handoff](../navigation-v31/HANDOFF-HOME-2026-12-24.md) records the calibration task and the earlier stationary USB check.

## Compare the registration results

Three historical movement recordings were replayed offline in V3.3 with their original times. All three stopped on missing or inconsistent evidence. Independent wheel measurements were unavailable, so the replays recorded zero verified coverage.

The [pinned registration experiment](https://github.com/minesoil/Argus_Vac_Main_Code/blob/ff3bd1a4b99c30e30fb5af193a2278a7bc2bfcf2/robot_control/argus_avoidance/results/2026-12-28-registration/README.md) used a separate synthetic dataset. It compared two fits on 597 pairs with known motion or known stillness, then tested 261 mirrored pairs. Its results support retaining the current fit. The experiment did not measure the physical robot’s movement.
