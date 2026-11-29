---
title: Volcano plot, gene table and gene sheets
description: Find the genes that changed, select them, and read everything GenoLens knows about one gene.
category: explore
order: 20
---

# Volcano plot, gene table and gene sheets

On the reading page of a comparison, the volcano plot, the gene tables and the gene sheets are linked. Whatever you select in one view shows up in the others.

## At a glance

Question 1, *How many genes change?*, opens with two big numbers, the genes up and the genes down, and the number of genes tested. Question 2, *Which genes matter most?*, lists the eight genes that rise most (**Rising most**) next to the eight that fall most (**Falling most**), each with its log2FC and adjusted p-value. Question 3, *Which processes move?*, lists the most significant enriched processes. Start there for a quick feel of the result, and click a gene's symbol to open its sheet.

## The thresholds

The **Thresholds: padj < …, |log2FC| > …** button in the header shows the values behind every count on the page. Click it to change them. It holds two controls, which also sit above the volcano plot in its expanded view:

- **padj <**: 0.05, 0.01, 0.005, 0.001 or 0.0001.
- **|log2FC| >**: 0.58 (1.5×), 1.0 (2×), 1.5 (2.8×), 2.0 (4×) or 3.0 (8×).

Changing a value updates the counts, the volcano plot, the tables and the network at once. The setting belongs to the study, so it applies to its other comparisons too. The widest values are the ones of the analysis: you can make the thresholds stricter here, not looser. [What counts as a differentially expressed gene](/docs/deg-thresholds) explains why.

## The volcano plot

The volcano plot sits under the numbers of question 1. **Open the volcano** shows it full-screen, with a **selection card** beside it.

Each dot is a gene. The horizontal axis shows the **log2 fold change**: to the right, higher in the test condition; to the left, lower. The vertical axis shows the significance (−log10 adjusted p-value): the higher the dot, the more significant the gene. Dotted lines mark the current thresholds.

- **Hover** a dot to see the gene, its log2 fold change and its adjusted p-value.
- **Click** a dot to open its gene sheet.
- **Shift-click** to add more genes to the selection.
- Use the **lasso** tool of the chart toolbar to circle a group of genes.
- **Clear selection** starts over.

All significant genes are drawn. To keep the plot responsive, the non-significant background is thinned out to at most 5,000 dots.

The chart toolbar, which appears when you hover the plot, also downloads the plot as a PNG image.

## The gene tables

The two short tables of question 2 list the genes that move most. For the complete list, click **All genes**: the **Genes** view opens with every differentially expressed gene at the current thresholds, sorted by adjusted p-value.

- Sort by **Gene ID**, **Log2FC** or **Padj** by clicking the column header.
- Show only **UP** or **DOWN** genes with the regulation filter.
- Hide or show columns from the **Columns** menu.
- Choose 25, 50, 100 or 200 rows per page.
- Click a row to select the gene and open its sheet. Shift-click (or Cmd/Ctrl-click) adds genes to the selection.
- The star in the first column **bookmarks** the gene (see [Bookmarks and gene lists](/docs/bookmarks-and-gene-lists)).

When you have selected genes in the volcano plot, the table shows only those genes. The **Export** menu above the table downloads the list (see [Exports and PDF reports](/docs/exports-and-reports)).

## The gene sheet

Selecting a single gene opens its sheet at the right of the page, over the expanded view if one is open. **Esc** closes it. (The volcano view has no sheet: its selection card describes the gene instead.) The sheet holds:

- the verdict (up, down or not significant at your thresholds), its log2 fold change and its adjusted p-value;
- **Expression by condition**: a box plot of its normalised expression in each sample group;
- **In N enriched pathways**: the enriched terms the gene belongs to;
- **Interaction partners** from the STRING database, with an **Open in STRING** link;
- a bookmark button;
- **Across this study**: the same gene in the other comparisons of the study, one line each with its log2FC and adjusted p-value. A line opens that comparison on the gene. The list stops at the 50 most significant results and says so;
- links to **NCBI Gene** and **UniProt**.

> **Tip:** look at the box plot before you trust a single gene. A large fold change carried by one outlier sample shows up immediately.

### Finding a gene across your studies

To see where a gene changes without opening each comparison, press **⌘K** (Mac) or **Ctrl+K** (Windows, Linux) and type at least two characters of its symbol or Ensembl ID. The **Genes** group lists the comparisons where the gene was found, in your own studies and in studies shared with you:

- each line reads **gene · comparison · study**, followed by the direction (**Up**, **Down** or **NS**), the log2 fold change and the adjusted p-value;
- exact matches come first, then genes that only start with what you typed (TP53 before TP53BP1), each sorted by adjusted p-value;
- only the six best matches are shown, so type more of the name to narrow the list.

Choosing a line opens that comparison with the gene's sheet already open. If no comparison contains the gene, the palette says *No gene matches*. Only comparisons whose results are ready are searched.

## Working with a set of genes

Selecting several genes (shift-click or lasso) opens no sheet. The selection card of the volcano view, which you open with **Open the volcano**, summarises the set instead. It shows the **Strongest fold change** and **Most significant** genes of the set, and offers:

- **Save list**: keeps the selection as a named gene list in the study.
- **Bookmark all**: bookmarks every selected gene.
- **Enrich these**: runs a functional enrichment on this set only (Pro plan).
- A CSV or JSON download of the selection.

## Method statistics

When the analysis ran several methods, the **Method statistics** view (a button under the volcano plot) shows the p-values of **DESeq2**, **edgeR**, **limma** and their **Stouffer** combination side by side for each gene. The highlighted method is the one that decided the DEGs: DESeq2 for an analysis run in GenoLens, the Stouffer combination for most imported multi-method tables. The others are there to check concordance. **Download all methods (.csv)** exports them for every gene. Genes on which the methods disagree deserve a second look.

## Other tools under the volcano plot

- **Heatmap**: see [Sample structure, heatmaps and clustering](/docs/sample-structure-and-clustering).
- **Database lookup**: paste a list of genes and run an enrichment against the STRING database (see [Interaction networks](/docs/interaction-network)).
- **Custom charts**: draw your own PCA, UMAP or box plot on a set of genes you choose (needs an expression matrix).
