---
title: Comparing several comparisons
description: Find the genes shared by several comparisons or unique to one, and plot one contrast against another.
category: explore
order: 50
---

# Comparing several comparisons

Once a study holds several comparisons, a common question is what they have in common. The **Compare** page answers it: two comparisons gene by gene, or three to five as a Venn diagram.

## Opening Compare

On the study page, tick the box at the start of two or more rows of the **Comparisons** table. The boxes appear once the study has at least two comparisons. A bar at the bottom shows how many you ticked, with a **Compare** button. It says *Tick one more to compare* until you have two. You can tick comparisons from different analyses of the same study.

Compare has no thresholds of its own. It shows the study's thresholds (**Thresholds: padj < …, |log2FC| > …**) and follows them. To change them, open any comparison of the study and use its **Thresholds** button. [What counts as a differentially expressed gene](/docs/deg-thresholds) explains the setting.

The number of comparisons you ticked decides what the page shows.

## Two comparisons: contrast scatter

> Requires the **Scientific tools** add-on. Without it, a **Pro** or **Enterprise** plan opens the two comparisons as a Venn diagram instead (see below). With neither, a locked block asks for access.

Two selectors at the top, **First comparison (x axis)** and **Second comparison (y axis)**, let you swap either comparison for another one of the study.

Five figures sum up the overlap: **Up in both**, **Down in both**, **Only in the first**, **Only in the second** and **Opposite directions**.

Below, each dot is a gene, placed by its log2 fold change in the first comparison and in the second. GenoLens colours the genes by class:

- **Same direction**: significant in both, in the same direction.
- **Opposite directions**: significant in both, in opposite directions.
- **Only in the first** / **Only in the second**: significant in one only.
- **Not significant** in either.

The **Spearman ρ** correlation sums up how similar the two responses are: close to 1, they are alike; close to 0, unrelated; negative, opposite. **Pearson r** is shown next to it. A line also counts the **Shared genes**, and the genes that the other comparison did not test. A table lists the genes that differ between the two comparisons.

The plot is thinned out for speed, but every gene in opposite directions or only in one comparison is always drawn. **Export all genes (.csv)** downloads every gene.

## Three to five comparisons: Venn diagram

> Available on the **Pro** and **Enterprise** plans. Without one, a locked block says so and leads to the plans.

The Venn runs on its own for the comparisons you ticked. Under **Select comparisons** you can change the choice (2 to 5) and click **Generate analysis** again.

With two or three comparisons, GenoLens draws a **Venn diagram** whose areas are proportional to the number of genes. With four or five, it draws an **UpSet plot**: each bar is one combination of comparisons, and the dots below show which combination. UpSet plots stay readable when a Venn diagram with four or more sets would not.

- **Click a region** or a bar to select its genes.
- **Inspect the N-gene core →** selects the genes found in every compared comparison. These are often the core response.
- **Export genes (CSV)** and **JSON** download the selected genes.
- **Run functional enrichment** tests the selected genes against the functional databases, which tells you what the shared (or unique) genes do.

DEGs are counted at the study's thresholds. The number on each comparison's card was taken when the results were produced: once you tighten the thresholds, it reads *N DEGs at ingestion*.

**Typical uses:**

- *Several treatments against the same control*: the shared genes are the common response; the genes unique to one treatment are its specific signature.
- *A time course*: follow which genes appear, persist or disappear over time.

## Finding a comparison

Each study's page lists its comparisons, with their **Up** and **Down** counts. To jump to a comparison of any study, press **⌘K** and type part of its name.
