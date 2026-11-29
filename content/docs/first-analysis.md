---
title: Your first analysis, step by step
description: From an empty account to your first list of differentially expressed genes.
category: getting-started
order: 20
---

# Your first analysis, step by step

This walkthrough takes you from an empty account to your first results. Allow a few minutes of your time, plus the time the pipeline needs to run. That depends on the size of your data; count on several minutes for a typical study.

## Before you start

Have three **tab-separated** text files ready (`.tsv` or `.txt`):

1. **A count matrix**: one row per gene, one column per sample, with raw (not normalised) read counts.
2. **A sample sheet**: one row per sample, with at least a sample name and its condition.
3. **A comparison list**: which condition to compare with which. You can skip this file and build the comparisons on the New analysis page instead.

[Preparing your files](/docs/preparing-files) shows the exact layout, with examples. No data at hand? You can [import a public dataset from GEO](/docs/geo-import).

## 1. Open the New analysis page

Click **New analysis** in the top bar. The page shows three blocks, one under the other. The second opens once your count table is in, and the third once your sample sheet is in.

## 2. Add your counts

In the **Your counts** block:

1. Choose the study in **Study**. To start a new one, pick **New study…** and type a **New study name**, such as the name of your experiment. GenoLens creates the study when your first file goes up, not before. If you came from a study page, that study is already chosen.
2. Drop your count matrix on the **Count Matrix** card, or click **Choose file**. The card shows *Processing…* for a moment, then turns green.

## 3. Add your samples

In the **Samples and groups** block, drop your sample sheet on the **Sample Metadata** card. When both files are in, GenoLens checks them against each other and reports under the card: a problem that stops the analysis (*Fix this before continuing*), warnings, or *All checks passed*. The checks are listed in [Launching an analysis](/docs/running-an-analysis).

## 4. Choose the comparisons

In the **Comparisons** block:

1. Define your comparisons:
   - With the builder: choose the **Grouping (condition) column** of your sample sheet. Then, for each comparison, pick a **Test condition** and a **Reference condition**. The name fills in automatically as `test_vs_reference`. Click **Add a comparison** for more, then **Use these comparisons**.
   - Or click **Upload a contrast file instead** and drop your comparison list.
2. Type an **Analysis name**, for example *First pass, default settings*.
3. Check the **Species**. It is needed for the functional enrichment.
4. Leave **Method settings** folded. It keeps sensible defaults: adjusted p-value below 0.05, fold change of at least 1.5×, and all three statistical methods, with DESeq2 deciding.

The settings are explained in [Analysis settings explained](/docs/analysis-settings).

## 5. Start the analysis

1. Above the button, a notice shows how many analyses you have left this month. One launch counts as **one analysis**, whatever its number of comparisons.
2. Click **Start the analysis**. If something is missing, GenoLens puts the cursor on it and says what, for instance *Add a count table first*.
3. GenoLens takes you to the study page, where the analysis is already queued.

## 6. Wait for the results

A line above the **Comparisons** table shows the analysis as *Queued*, then *Running* with its current step. On Home, the study reads *Computing*. You can leave the page: the analysis keeps running. **Cancel** stops it.

When the analysis is done, its comparisons appear in the table, each with its number of up- and down-regulated genes.

## 7. Read a comparison

Click a comparison's name in the table. Its reading page opens with five questions and their answers, from *How many genes change?* to *What can you apply it to?* Scroll down for the figure behind each answer.

Next steps:

- [Finding your way around a comparison](/docs/comparison-page)
- [Volcano plot, gene table and gene sheets](/docs/volcano-and-gene-table)
- [Functional enrichment](/docs/functional-enrichment)
