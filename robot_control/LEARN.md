# What happens when Argus misses a scan?

A missing scan tells the controller to stop requesting movement. The wheels in the simulation still turn for a moment. This exercise lets you find out why, change one input and write a test for the result.

Use the [code repository on main](https://github.com/minesoil/Argus_Vac_Main_Code/tree/main). The manual and the code live in separate repositories. This exercise uses a simulated room and needs no robot, camera or network connection once the code and Python dependencies are local.

## 1. Run one experiment

Open the code repository root in VS Code. Select a Python interpreter with [NumPy and OpenCV](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/requirements-v3.txt). Choose **Run and Debug** and then **Argus - Missing scan lesson (offline)**. Or open a terminal at the code repository root and run these two lines.

```sh
cd robot_control/argus_avoidance
python -B -m argus_avoidance.scan_lesson --miss 1
```

Keep this terminal in the same folder for the rest of the exercise. The [lesson](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/argus_avoidance/scan_lesson.py) uses the lounge, seed 17 and a delay of two requests. Each decision is 0.2 seconds apart.

## 2. Read one row at a time

| Time | What to look for |
| --- | --- |
| 1.8 s | Argus requests forward travel. Two earlier requests are already in the queue. |
| 2.0 s | The scan is missing. The state changes to `HOLD`. The new direction is empty. |
| 2.2 s | A fresh scan arrives. One old forward request is still waiting. |
| 2.4 s | Both queue entries are empty. The simulated wheels are slowing down. |
| 3.0 s | The robot has stopped and can check the route again in `ASSESS`. |
| 3.2 s | It requests forward travel again. |

**Try a prediction.** If four scans go missing, will Argus move again? What about five?

```sh
python -B -m argus_avoidance.scan_lesson --miss 4
python -B -m argus_avoidance.scan_lesson --miss 5
```

Hint — start at 2.0 s and count in steps of 0.2 s. Find where [the supervisor](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/argus_avoidance/mission_v2.py) checks `_sensor_due` and where it clears that deadline.

Four misses let the next scan arrive at 2.8 s. Five let it arrive at 3.0 s, exactly at the deadline. The supervisor checks the deadline first, so it reports `FAULT_STOP` even though that last scan is fresh. A normal five-second trial ends with `TIMEOUT` after braking. Those outcomes describe different events.

## 3. Add a test of your own

Open [test_scan_lesson.py](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/tests/test_scan_lesson.py). In its test class, add a method called `test_four_misses_recover`. Call `simulate(4)`, then check the final outcome and the first forward request after the gap. Try writing the two assertions before looking below.

```sh
python -B -m unittest tests.test_scan_lesson -v
```

**One possible answer** uses the first row with a new forward command after 2.0 s. Keep the method indented inside the test class.

```python
    def test_four_misses_recover(self):
        trial = simulate(4)
        self.assertEqual(trial["result"]["outcome"], "TIMEOUT")
        resumed = next(row for row in trial["trace"]
                       if row["t"] >= 2.0 and row["direction"] == "forward")
        self.assertEqual(resumed["t"], 3.2)
```

To see a useful failure, change the expected value from `3.2` to `3.0` in your new test. Read the two values in the failure message. Restore `3.2` and rerun it.

## 4. Follow a decision through the code

| Question | Where to put a breakpoint |
| --- | --- |
| What did the sensor send? | In [closed_loop_v2.py](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/argus_avoidance/closed_loop_v2.py), stop at `if tick in dropout` with the condition `tick == 10`. |
| Can this scan update the map? | In [mapping.py](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/argus_avoidance/v3/mapping.py), inspect `LocalMap.observe`. |
| Could a proposed direction fit? | In [lidar_v2.py](https://github.com/minesoil/Argus_Vac_Main_Code/blob/main/robot_control/argus_avoidance/argus_avoidance/lidar_v2.py), inspect `obs.routes` and `preferred`. |
| Why is the robot still moving? | Return to `closed_loop_v2.py`. Compare `command`, `pending`, `applied` and `speed`. |

For a second experiment, change only the room in your local copy. Keep a short note with your prediction, the input you changed, the first different row and the test you added. Leave the stop deadlines and clearance checks intact.

[Read the passive sensor check and registration experiment](progress/2026-12-28-passive-sensor-check.md) · [Compare two navigation versions](navigation-v36/RESULTS.md) · [Read the build timeline](TIMELINE.md)
