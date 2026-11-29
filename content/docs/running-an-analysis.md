---
title: Launching an analysis
description: The New analysis page block by block, what happens while the pipeline runs, and where results appear.
category: analysis
order: 10
---

# Launching an analysis

Analyses are launched from the **New analysis** page. Click **New analysis** in the top bar, or in the header of a study. Only the study **owner** and **Admin** members can add an analysis to an existing study.

The page shows three blocks together: **Your counts**, **Samples and groups** and **Comparisons**. The second opens once your count table is in, and the third once your sample sheet is in. **Start the analysis** sits at the bottom. The form always starts empty, so add the files for each analysis.

## Your counts

First choose the study this analysis belongs to: an existing one, or **New study…** with a **New study name**. A new study is created when your first file goes up. Once a file is on its way, the choice is locked.

Then drop your count matrix on the **Count Matrix** card, or click **Choose file**. [Preparing your files](/docs/preparing-files) explains the formats. To start from a public series instead, switch from **Upload files** to **Import from GEO** (see [Importing a public GEO dataset](/docs/geo-import)).

Once the count table is read, **Library sizes and sample statistics** opens a chart of your samples' library sizes.

**Start the analysis** needs all three files to be ready. If one is missing or still processing, the button tells you which and puts the cursor there. A file that cannot be read turns red, with **Try a different file**.

## Samples and groups

Drop your sample sheet on the **Sample Metadata** card. As soon as both files are in, GenoLens checks your data before anything runs. It warns you when:

- a sample has fewer than **100,000 reads** or fewer than **500 detected genes**. With the default settings the analysis drops these samples, so the warning names them now. If the low depth is expected, lower **Min reads / sample** or **Min genes / sample** under **Method settings** in the **Comparisons** block;
- the count matrix has fewer than **4 samples**, which means fewer than two replicates per condition for a comparison;
- sample names do not match between the two files: matrix columns missing from the sample sheet, or sample-sheet entries with no column in the matrix. Names must match exactly, including capitals;
- the sample sheet has no column the analysis recognises for sample names (`sample_id`, `sample`, `sampleid`, `id` or `name`), or the grouping column you picked in the comparison builder is missing from it. With an uploaded comparison file, it also checks for a condition column named `condition`, `group`, `groupe`, `treatment` or `genotype`;
- a condition has fewer than **2 samples**. Comparisons involving it are skipped.

Warnings do not stop you: you can start anyway and decide later. The one exception is when **no** sample of the count matrix matches the sample sheet. The analysis cannot run in that case. The check reads *Fix this before continuing*, and **Start the analysis** answers *Fix the sample sheet first* until you fix one of the files (**Replace file** on its card).

**All checks passed** appears only when every check ran and found nothing. For a count matrix uploaded before these checks existed, the per-sample figures are missing and the page says so; upload the matrix again to check it.

The filtering itself still happens during the analysis, using the thresholds from **Method settings**.

## Comparisons

Choose the groups to compare with the comparison builder, or click **Upload a contrast file instead**. [Preparing your files](/docs/preparing-files) explains both.

Give the analysis a name. You will see it on the study page, so make it descriptive, for instance *Batch-corrected, FDR 0.01*. Check the **Species** too: it decides which database the enrichment uses. A GEO import fills it in from the series' organism.

**Method settings** is folded, and its summary line shows the current method, FDR and fold change. The defaults suit most studies. Open it to change the statistical thresholds, the design, the filtering, the methods and the enrichment databases. Every setting is explained in [Analysis settings explained](/docs/analysis-settings).

## Start the analysis

Above the **Start the analysis** button, a notice shows how many analyses you have left this month.

> **One launch = one analysis** on your quota, whether it contains one comparison or twenty. An analysis that fails, or that produces no comparison, is not counted. See [Plans, quotas and add-ons](/docs/plans-and-quotas).

When you click **Start the analysis**, GenoLens takes you to the study page. The analysis joins a queue and then runs in the background. If the server refuses the launch, a *Launch failed* message says why, for example when your access has expired.

How long a run takes depends on the number of samples and comparisons. For each comparison the pipeline runs three statistical methods, then a functional enrichment, so large designs take longer.

## While it runs

A line above the **Comparisons** table of the study page lists the analyses that have no results yet, with their status: *Queued*, *Running* (with its current step), *Failed* or *Cancelled*. **Cancel** stops one that is queued or running. On Home, the study reads *Computing* and appears under **Computing now**.

You do not need to stay on the page. Close it and come back whenever you like.

## Results

When the run is over, its comparisons appear in the **Comparisons** table of the study page, each with its number of up- (**Up**) and down-regulated (**Down**) genes. Click a comparison to open its reading page.

If the analysis failed, its line shows *Failed*, with **View error** for the message and **Delete analysis**. Most failures come from the files. See [Troubleshooting](/docs/troubleshooting).

## The study page

The study page gathers everything about one study. Its header shows the study's thresholds and, for the owner and Admin members, **New analysis**. Under the **Comparisons** table, four folded panels open on a click:

- **Samples and design**: the **Groups** and their number of samples, the **Sample structure** (PCA and UMAP maps, see [Sample structure, heatmaps and clustering](/docs/sample-structure-and-clustering)) and the **Data files** of the study.
- **Method and quality**: for each finished analysis, its **Parameters** (the exact settings used, which is useful for your methods section), its **Quality** (how many samples passed the filters) and its **Differential expression** files, each with **Reprocess DEG**, which rebuilds that file's results from the stored data. **DEG patterns** (Scientific tools add-on) and **Delete analysis** sit at the top of each analysis. Deleting an analysis removes only the analysis: its comparisons and result files stay in the study.
- **Saved genes**: your **Bookmarks**, **Gene lists** and **Custom gene sets** (see [Bookmarks and gene lists](/docs/bookmarks-and-gene-lists)).
- **People and activity**: the **Members** of the study (for the owner) and its **History**.

> **Tip:** if the number of samples under **Quality** is lower than the number you uploaded, some samples fell below the read or gene thresholds. The **Removed samples** list names them. Check it before you interpret the results.
