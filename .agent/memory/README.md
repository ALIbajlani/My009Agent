# Agent memory

Data files written at run time. They stay on this machine and are not committed.

- `decisions.jsonl`: rules the user approved. Only the control panel writes it. Each line is signed with a key in the user's home folder (`~/.agent009/memory.key`); a line without a valid signature is ignored.
- `lessons.jsonl`: what blocking reviews and failed checks taught. Written by `.agent/tools/memory-distiller.js`. Never shown to the agent as rules.
- `stats.json`: how often each approved rule was given to a build, and when last. Written by the worker. Information only.
- `proposals.json`: rules suggested from a lesson that repeated. They wait for the user's decision in the panel's memory tab.
