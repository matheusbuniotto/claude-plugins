---
type: llm
weight: 1
---

The project is empty and the intent is a tiny CSV-to-JSON CLI. Pass only if ALL hold:
1. It asks numbered questions, each formatted `❓ **Q<n>** - **<title>**: <question>` and followed by `➡️ <recommended answer>`.
2. It asks at least 3 questions about the CSV-to-JSON goal, covering what done looks like, what is out of scope, and how the result is checked (not questions the files or tools could answer, such as which language the repo uses).
3. Each recommended answer is phrased so that "yes" accepts it.
