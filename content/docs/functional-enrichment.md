---
title: Functional enrichment
description: Which biological processes and pathways your differential genes point to, and how to read the results.
category: enrichment
order: 10
---

# Functional enrichment

A list of several hundred genes is hard to read gene by gene. Functional enrichment asks a simpler question: **which biological functions are over-represented among my differential genes?** If 40 of your 300 up-regulated genes belong to *inflammatory response*, while chance would predict 5, that function is *enriched*.

## When enrichment is computed

Enrichment runs **automatically at the end of every analysis**, for each comparison, using the species you chose. It covers three directions:

- **All** differential genes;
- **Up**-regulated genes only;
- **Down**-regulated genes only.

Look at the directions separately: up- and down-regulated genes often point to different biology, which is blurred when they are pooled.

Genes enter the enrichment at the thresholds set for the analysis: by default **FDR < 0.05** and a **1.5-fold change** (|log2FC| ≥ 0.58). Only terms with an adjusted p-value below the **Enrichment FDR threshold** (0.05 by default, under **Method settings** on the New analysis page) are kept. The **Filter** panel of the **Processes** view shows the thresholds your analysis used.

If the enrichment step fails, the analysis still succeeds: you keep your differential genes, and the enrichment section says no results are available.

## The databases

| Database | What it describes |
|---|---|
| **GO BP** (Gene Ontology, Biological Process) | Processes such as *cell cycle* or *immune response*. Usually the most informative. |
| **GO MF** (Molecular Function) | Activities such as *kinase activity* or *DNA binding*. |
| **GO CC** (Cellular Component) | Locations such as *mitochondrion* or *synapse*. |
| **KEGG** | Curated metabolic and signalling pathways. |
| **Reactome** | Detailed reactions and pathways. |
| **MSigDB Hallmark, C5, C7** | Curated gene-set collections: 50 well-defined biological states (Hallmark), ontology sets (C5), immunological signatures (C7). |

## Reading the results

On a comparison's reading page, question 3, *Which processes move?*, shows the seven most significant processes. Each has a bar (the −log10 of its adjusted p-value) and an arrow for its direction. Click one to open its sheet: its identifier, its FDR and its genes with their log2FC and adjusted p-value. **Select these genes** makes them your selection.

To see every enriched term, click **Every process**: the **Processes** view opens. Choose a database and a direction (**All DEGs**, **Upregulated Only**, **Downregulated Only**). Four views are available:

- **Dot Plot** (default): the top 20 terms. Dot size is the number of your genes in the term; colour is the significance (−log10 FDR).
- **Histogram** and **Radar Chart**: the same terms, drawn differently.
- **Table**: every term, with its genes. Export it as CSV, JSON or HTML.

Enrichment is computed once, during the analysis. The **Filter** panel only narrows the stored results. It does not start a new computation:

- **Database / Category** and **Regulation** choose which stored enrichment you see;
- **Show terms with adj. p-value ≤** hides terms above a stricter cut-off than the one used for the analysis;
- **Min / Max term size** hide terms annotated to too few or too many genes (the second number in the table's **Genes** column). Lowering the maximum drops broad, generic terms.

To enrich with other thresholds, run a new analysis with different settings.

## Interpreting enrichment well

- **Trust themes, not single terms.** Ten related terms pointing to the same process weigh more than one very significant isolated term.
- **Big, generic terms** (*metabolic process*, *cellular process*) are almost always enriched and say little. Prefer specific ones.
- **Few DEGs, few results.** With fewer than about 50 differential genes, over-representation has little power. Try [GSEA](/docs/gsea), which does not need a cut-off.
- **Enrichment is a hypothesis**, not a proof: it tells you where to look. Validate the key genes of the key terms.

## Enriching your own gene set

Click **Open the volcano**, select genes, and click **Enrich these** in the selection card (Pro plan). Or use **Run functional enrichment** on the Venn diagram of [Compare](/docs/multi-comparison) to enrich shared or unique genes.

## Browsing Gene Ontology

Press **⌘K** and choose *Ontology browser* under **Tools**. The page, titled *Gene Ontology Browser*, lets you search a GO term by name or identifier (for example `mitochondrion` or `GO:0005739`), read its definition, and move up to its parents or down to its children.
