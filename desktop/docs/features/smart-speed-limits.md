# Smart speed limits
<!-- group: Speed and queue -->

Smart speed rules cap download and upload speed while a condition is true. Every active rule applies at once, and **the lowest cap wins**. When no rule is active, your normal limits apply.

## Rule conditions

| Condition | Applies when |
| --- | --- |
| Schedule | The clock is inside the time window on the chosen days. Windows may pass midnight. |
| Size | A download that is not finished and not paused is at least the chosen number of gigabytes. |
| Process | One of the named programs is running. A Steam option also matches anything started from a Steam library folder. Desktop app only. |
| VPN | The VPN is on, or off. |
| Home Assistant | An entity in your Home Assistant has, or does not have, a chosen state. |

## Creating a rule

Give the rule a name, pick the condition, and set a download cap, an upload cap, or both, in KB/s. A rule needs at least one cap. A rule with an existing name replaces it.

You can switch a rule off without deleting it. Start from an example in Tools > Starter presets ([starter presets](starter-presets.md)).

## Home Assistant

Connect once with your Home Assistant address and a long-lived access token. The token is stored encrypted and is never exported ([export centre](export-centre.md)). The entity id looks like `person.alex`.

## Alternative limits and the scheduler

Separate from smart rules, the automation settings have an *alternative* pair of limits that you can switch on by hand or by a weekly schedule. See [automation](automation.md).

The Log tab records every time a rule starts or stops applying.
