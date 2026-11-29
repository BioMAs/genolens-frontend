---
title: How GenoLens works
description: The five building blocks of the app, and the path from raw counts to a shareable result.
category: getting-started
order: 10
---

# How GenoLens works

GenoLens turns an RNA-seq count table into differential expression results. You can then explore, interpret and share those results without writing code. You bring the counts and a description of your samples. GenoLens runs the statistics, the quality filtering and the functional enrichment.

## The five building blocks

| Term | What it is |
|---|---|
| **Study** | One count table, its samples and every comparison you draw from it. A study also holds its analyses and the people you share it with. A few screens still say *project* for the same thing. |
| **Dataset** | A file in a study: the count matrix, the sample sheet or the list of comparisons. |
| **Analysis** | One run of the statistical pipeline on those files, with a given set of settings. |
| **Comparison** | One contrast inside an analysis, such as *Treated vs Control*. Each comparison has its own reading page. |
| **DEG** | A *differentially expressed gene*: a gene whose expression changes significantly between the two conditions of a comparison. |

One analysis usually contains several comparisons. You can run several analyses in the same study, for instance to try other settings.

## The path through the app

1. Click **New analysis** in the top bar. One page opens with three blocks: **Your counts**, **Samples and groups** and **Comparisons**.
2. **Add your three files**: the count matrix in **Your counts** (together with the study it belongs to), the sample sheet in **Samples and groups**, and your comparisons in **Comparisons**. You can import a public dataset from GEO instead of uploading the first two. See [Preparing your files](/docs/preparing-files).
3. **Start the analysis**, with the default settings or your own. The pipeline runs in the background and the study page shows its progress. See [Launching an analysis](/docs/running-an-analysis).
4. **Open a comparison** from the study page to read what changed. The page answers five questions, from *How many genes change?* to *What can you apply it to?* See [Finding your way around a comparison](/docs/comparison-page).
5. **Interpret and share** your results. You can run functional enrichment, get an AI reading, export files, generate a PDF report and share the study with colleagues.

## Where things are

The bar at the top of every page holds:

- the **logo**, which takes you Home;
- the **breadcrumb**, which says where you are and leads back up: from a comparison to its study, from a study to Home;
- the **search** box (**⌘K**), described in the tip below;
- **New analysis**;
- the **help** menu (the **?** icon): *Take the tour* when the page has one, and *Documentation*, which opens these guides;
- your **AI credits**, as a small badge such as *12 AI* or *Unlimited*;
- the **account menu**: *Profile*, the light or dark theme, *Admin* for administrators, and *Sign out*.

Your work lives on three pages:

- **Home** lists your studies, including the ones shared with you. A search box finds a study by name. Each row shows a state (*Computing*, *Ready*, *Ready · N failed*, *Failed* or *No results yet*) and a **Delete study** button. **Pick up where you left off** brings back the last comparison you read, as remembered by this browser. **Computing now** lists what is running, and **Latest notes** gathers recent uploads, analyses and comments across your studies.
- **The study page** shows one study: its comparisons in a table, its status line, its analyses and their parameters. It is also where you pick two or more comparisons to put side by side with **Compare**.
- **The reading page** of a comparison shows its results, one question after the other.

> **Tip:** press **⌘K** (Mac) or **Ctrl+K** (Windows, Linux) anywhere to open the command palette. From it you can find a gene in all your comparisons (type its symbol or Ensembl ID), jump to a study or a comparison, open a tool (under **Tools**: *Power analysis*, *Ontology browser* and *Drug discovery*), open *Profile & plan*, switch between the light and dark themes, turn on the colour-blind-safe chart palette, or replay the guided tour of the current page.

## What GenoLens does not do

- It starts from **counts**, not from sequencing reads. Alignment and quantification (STAR, Salmon, featureCounts…) must be done first.
- It currently handles **bulk transcriptomics** only. The New analysis page offers no other data type yet.
