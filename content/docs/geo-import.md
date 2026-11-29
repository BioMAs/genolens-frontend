---
title: Importing a public GEO dataset
description: Start from a published study on NCBI GEO instead of your own files.
category: data
order: 20
---

# Importing a public GEO dataset

You can start from a public series on **NCBI GEO** instead of uploading your own files. This is handy to try GenoLens, or to compare your results with published data.

## Which datasets can be imported

Only **human and mouse** series for which NCBI provides a **pre-computed count matrix** can be imported. Many recent RNA-seq series have one. Microarray series and series without NCBI counts cannot be imported. The **Import** button stays greyed out for a series that is not human or mouse.

## Importing a series

1. Click **New analysis** in the top bar.
2. In the **Your counts** block, choose the study: an existing one, or **New study…** with a **New study name**. A new study is created when the import starts.
3. Switch from **Upload files** to **Import from GEO**.
4. Type a GEO accession (for example `GSE…`) or keywords, and click **Search**. You can choose how many results to list.
5. Click **Import** next to the series you want.

GenoLens creates two datasets in the study: **GEO {accession} — counts**, the count matrix, and **GEO {accession} — samples**, the sample sheet built from the GEO sample descriptions. Back on the form, the **Count Matrix** and **Sample Metadata** cards are green, and the **Species** is filled in from the series' organism.

## After the import

The sample sheet built from GEO descriptions does not always use the column names the pipeline expects, and conditions are sometimes spread over several columns. Before launching an analysis:

1. Read the checks under the **Sample Metadata** card, in the **Samples and groups** block.
2. In the **Comparisons** block, pick the column that holds the condition you want to compare under **Grouping (condition) column**, and build your comparisons with the comparison builder.
3. If the GEO sheet does not fit, prepare your own sample sheet (a `sample_id` column and a `condition` column, see [Preparing your files](/docs/preparing-files)) and upload it with **Replace file** on the **Sample Metadata** card.

> Importing, uploading and re-processing datasets in an existing study require the **owner** or an **Admin** member of the study.
