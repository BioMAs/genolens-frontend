---
title: Troubleshooting and FAQ
description: What to do when an upload fails, an analysis fails, a comparison is missing or results look wrong.
category: getting-started
order: 30
---

# Troubleshooting and FAQ

## Uploading files

**"Unsupported file type" or "File extension … not allowed".**
Use `.tsv`, `.txt`, `.csv` or `.xlsx`. Old Excel files (`.xls`) are refused: save them again in another format. For analyses, prefer **tab-separated** text (see below).

**The card says "processing failed".**
GenoLens could not read the file. Check that it is a plain table with a header row and no merged cells, notes or empty lines above the header. Then click **Try a different file**.

## When an analysis fails

Open the study page. A failed analysis appears in the line above the **Comparisons** table, marked *Failed*: click **View error** to read the message. The most common causes:

**The files are not tab-separated.**
The pipeline reads tab-separated files. A CSV or Excel file can upload without an error and still make the analysis fail. Save the three files as `.tsv`, then start a new analysis and upload them again. See [Preparing your files](/docs/preparing-files).

**"samples.tsv needs a sample ID column" or "needs a condition column".**
The sample column must be called `sample_id`, `sample`, `sampleid`, `id` or `name` (capitals do not matter). For the condition column, the easiest fix is to build the comparisons with the comparison builder of the New analysis page and pick your column under **Grouping (condition) column**: any name works then. With an uploaded comparison file, the condition column must be called `condition`, `group`, `groupe`, `treatment` or `genotype`. The checks under the **Sample Metadata** card flag a missing column before you start.

**"Condition column '…' was not found in samples.tsv".**
The comparisons were built on a column that is not in the sample sheet used by the analysis, usually because the sheet was replaced afterwards. Build the comparisons again on the New analysis page, on the current sample sheet.

**An error about the comparison file.**
Your comparison file needs three columns: a name (`comparison`), the test condition (`condition1`) and the reference (`condition2`). The easiest fix is to use the comparison builder of the New analysis page instead of a file.

## The analysis finished but a comparison is missing, or there are no results

The analysis succeeded but skipped comparisons it could not run. Most of these causes are also flagged by the checks under the **Sample Metadata** card on the New analysis page, before you start, so look there first when you set up the next analysis. Check that:

- the sample names of the count matrix and the sample sheet are **exactly** the same, including capitals, spaces and underscores;
- the condition names in your comparisons are spelled exactly as in the sample sheet;
- each condition still has **at least two samples** after filtering. Samples with fewer than 100,000 reads or 500 detected genes are dropped with the default settings: look at **Quality** in the **Method and quality** panel of the study page, which lists the removed samples.

**"Fix the sample sheet first" when you click Start the analysis.**
The check under the **Sample Metadata** card reads *No sample in the count matrix matches the sample sheet*: no sample name of your count matrix appears in the sample sheet. It lists both sets of names so you can compare them. Common causes: a prefix or suffix on one side (`S1` against `S1.bam`), a different case (`ctrl_1` against `Ctrl_1`), or the wrong column used for sample names. Fix one file and upload it again with **Replace file**.

An analysis that produced no comparison does not count against your quota.

## Results

**There are very few differential genes.**
Check the sample map (PCA, under **Samples and design** on the study page). If the conditions overlap, the effect is small compared with the variability between replicates. More replicates help more than anything else. You can also try [GSEA](/docs/gsea), which detects coordinated modest changes, or a new analysis with an FDR of 0.1.

**Samples group by batch, not by condition.**
Add a `batch` column to your sample sheet and run the analysis again with the **~ batch + condition** design.

**I cannot loosen the thresholds on a comparison's page.**
That is expected: the thresholds of the analysis are the widest available. Run a new analysis with wider thresholds. See [What counts as a differentially expressed gene](/docs/deg-thresholds).

**The heatmap, the enrichment and the gene table do not count the same number of genes.**
They use different fold-change cut-offs. [What counts as a differentially expressed gene](/docs/deg-thresholds) lists them.

**A part of a comparison is locked or empty.**
A block with a lock means the part belongs to an add-on, or to a plan, that your account does not have: nothing is computed or shown behind it. Click **Ask for access** to request the add-on, or **View plans**. *No expression matrix* means the result was imported without per-sample expression, which **Heatmap**, **Custom charts** and **Signature score** need.

**Question 3 says "No enrichment file for this comparison" or "No process is enriched at these thresholds".**
There may be too few genes above the enrichment cut-off (2-fold change), or the species has no annotation for that database. Try another database in the **Processes** view, or GSEA.

## Account and quota

**"No analysis left this month".**
Your monthly quota is used up. It resets on the 1st of the month. Your results stay accessible meanwhile. See [Plans, quotas and add-ons](/docs/plans-and-quotas).

**A colleague cannot see my study.**
They need a GenoLens account, and you need to invite them from **Members** (in the **People and activity** panel of the study page) once that account exists. See [Sharing a study](/docs/project-sharing).

**A colleague sees the study but not the AI interpretation or a module.**
Those depend on the viewer's own plan and add-ons, not on the study's owner.

## Still stuck?

Write to **support@scilicium.com**. Include the study name, the analysis name and the error shown under **View error**.
