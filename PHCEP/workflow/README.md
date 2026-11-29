# 急性中風取栓流程 (EVT Workflow)

急性缺血性腦中風血管內取栓治療流程圖。

目前互動式分流工具與各階段紀錄：

- [急性中風分流工具](../Flowchart/Acute%20stroke%20triage.html)
- [Acute-stroke integration version record](../ACUTE_STROKE_VERSIONS.md)

Stage 1 runs locally by default. It does not connect to HIS, PACS, Render,
Google Sheets, or LINE for acute patient data or images.

A separate [synthetic-only shared Sheet prototype](../stroke-sheet/README.md)
supports test-case coordination, a Sheet-bound mini-app and an opt-in Google
OAuth snapshot connection. Neither has been validated end to end on Google.
It is not approved for real patient data or urgent notifications.

For the separate offline coordination model and the staged hospital-controlled
implementation and approval plan, see the
[hospital stroke implementation guide](./HOSPITAL_STROKE_GUIDE.md).

## EVT Flowchart 01

![EVT Flowchart 01](./EVT_Flowchart_01.png)

## EVT Flowchart 02

![EVT Flowchart 02](./EVT_Flowchart_02.png)
