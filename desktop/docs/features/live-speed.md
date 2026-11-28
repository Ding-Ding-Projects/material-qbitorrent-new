# Live speed
<!-- group: Documents and data -->

Tools > Live speed shows your download and upload speed as two live charts.

## What you see

- A line that scrolls with time, over the last minute.
- A glowing dot at the newest value, with the value beside it and an arrow for the trend.
- The lowest and highest values in the window, marked on the line.
- A soft fill under the line.

Move the mouse over the chart, or focus it and use the arrow keys, to see the value and time at any point. `Home` and `End` jump to the oldest and newest, and Escape clears it.

## Honest data

Each point is a real reading from the engine, once a second. If the engine stops answering, the chart says **No new data** instead of drawing a flat line. **Pause charts** stops adding readings.

## Reduced motion

With motion off, the chart redraws only when a new reading arrives. There is no easing, no scrolling and no pulse. All the values are still readable.

## Screen readers

A hidden table gives the latest, trend, lowest, highest and average values. The summary is announced at most once every ten seconds ([accessibility](accessibility.md)).

Other pages can reuse the chart through `window.__mqbLiveChart`. See [smart speed limits](smart-speed-limits.md) for what caps your speed.
