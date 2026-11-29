---
title: AI interpretation
description: Get a written biological reading of a comparison, ask questions about it, and know the limits of the AI.
category: enrichment
order: 40
---

# AI interpretation

> Available on the **Pro** and **Enterprise** plans.

GenoLens includes a language model that reads your results and writes about them in plain English. It helps you get a first reading quickly and put a result into words. It is **not** a substitute for your own analysis.

## AI Biological Interpretation

On the comparison's reading page, question 4, *What does it mean biologically?*, holds the **AI Biological Interpretation** panel. Click **Generate Interpretation**. Nothing is written until you do. The first generation can take up to a few minutes.

The AI is given a summary of the comparison: the number of up- and down-regulated genes, the **20 genes with the largest fold change** and the **15 most significant enriched pathways**. It does not see your raw data, your sample sheet or the rest of the study.

It writes a biological interpretation: the processes involved, what the top genes are known for, and hypotheses to test. The model and the date of generation are shown under the text. Once the interpretation exists, **Ask a Question** opens follow-up questions about it, and **Hide Q&A** closes them.

Each comparison has **one** interpretation, which is kept and shown again on your next visit.

The first sentence of the interpretation is also the answer to question 4 at the top of the page. Until the text is written, that answer reads *Not written yet: open question 4 to write it*. If your plan has no AI, it reads *The AI reading is not in your plan*.

## A second reading, for skin claims

With the CosmOmics module, the **Skin claims** view can also write a reading of its pathway nova, on request. It is described in [Signature score, drug targets and CosmOmics](/docs/apply-modules).

## Using the AI responsibly

- **Check every claim.** Language models can state wrong facts with confidence, including made-up gene functions or references. Check anything you plan to publish against the literature.
- **It sees a summary only.** It knows nothing about your experimental design, your controls or your sample quality unless you tell it in a follow-up question.
- **Hypotheses, not conclusions.** Use the text to decide what to look at next, not as a result in itself.
- **What leaves the page.** Only the summary described above is sent to the model, an open model deployed for GenoLens. It is not a public chatbot service, and your files are never sent to it.
