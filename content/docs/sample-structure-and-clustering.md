---
title: Sample structure, heatmaps and clustering
description: Check that your samples group as expected, and find genes that behave alike.
category: explore
order: 40
---

# Sample structure, heatmaps and clustering

Before you interpret a list of genes, check that your samples behave as expected: replicates should resemble each other and conditions should separate. GenoLens gives you three views for this.

## Sample structure: PCA and UMAP

On the study page, open **Samples and design**. Its **Sample structure** section places each sample on a map, one for each finished analysis. Samples with similar expression profiles sit close together. The maps are computed from the normalised (variance-stabilised) expression of all retained genes.

- **PCA** (principal component analysis) keeps the distances meaningful. **Variance explained** tells you how much of the total variation each axis captures.
- **UMAP** is better at showing groups, but distances between distant groups mean little. Switch between the two with the **PCA** and **UMAP** buttons above the map.
- **Color by** colours the samples by any column of your sample sheet: condition, batch, sex, date…

**What to look for:**

- Replicates of the same condition cluster together: good.
- Samples group by **batch** rather than by condition: there is a batch effect. Run the analysis again with the **~ batch + condition** design (see [Analysis settings explained](/docs/analysis-settings)).
- One sample sits far from all the others: it may be an outlier. Check it under **Quality**, in the study page's **Method and quality** panel, before you trust the comparison it belongs to.
- Conditions overlap completely: expect few DEGs. This is useful to know before you read the results.

## The comparison heatmap

On a comparison's reading page, under question 1, **Heatmap** opens **Heatmap & clustering**. It shows the expression of the differential genes in every sample. Genes and samples are ordered by similarity (Ward clustering), so blocks of genes that move together stand out.

- **Top DEGs** draws the most significant genes; **Current selection** draws the genes you selected in the volcano plot.
- Two display modes: **Normalized expression (z-score)**, where each gene is scaled so its pattern stands out whatever its level, and **Log2FC**.
- Side tracks show the condition of each sample and the direction of each gene.
- A small preview loads first; the full heatmap holds up to 2,000 genes.
- **Export matrix (.csv)** downloads the clustered values, and the chart toolbar downloads the image as PNG.

The heatmap needs the sample sheet to label conditions. When it is missing, a *Metadata file missing* warning is shown.

## DEG patterns

**DEG patterns** (Scientific tools add-on) groups differential genes by the shape of their expression profile across your samples, so genes that rise and fall together end up in the same group. Open it from the study page: in **Method and quality**, each finished analysis has a **DEG patterns** button. Set the **Number of clusters** (default 6) and the **Min cluster size** (default 15), then click **Compute patterns**. **Export gene → cluster (.csv)** downloads the group of each gene. Each group can then be enriched to see which functions share a pattern.
