---
title: Interaction networks and STRING lookup
description: See how your differential genes connect through known protein–protein interactions.
category: enrichment
order: 30
---

# Interaction networks and STRING lookup

Genes that change together often work together. The interaction network places your differential genes on the map of known protein–protein interactions from the **STRING** database, so that hubs and functional modules stand out.

## The interaction network

On a comparison's reading page, under question 2 (*Which genes matter most?*), click **Interaction network**. The **Interaction network** view opens in front of the page.

**Which genes it starts from:**

1. the genes of the process whose sheet you have open, if any;
2. otherwise, the genes you selected in the volcano plot;
3. otherwise, the **60 differential genes with the largest fold change**.

The view always says which of the three it is using.

| Setting | Options | Default |
|---|---|---|
| **Partners per gene** | 1, 5, 10, 25, 50 | 10 |
| **Maximum nodes by degree** | Top 50, 100, 300, All | 300 |

Only high-confidence interactions (STRING score ≥ 700 out of 1,000) are drawn. **Click a node** to select the gene, and use **Full screen** for large networks.

**What to look for:** densely connected clusters, which are often protein complexes or pathways, and highly connected genes (hubs), which are candidate regulators of the response.

> **Note:** the network asks STRING about the **species the analysis was launched with**, and the line above the network names the organism it used. Only a differential expression file with no analysis behind it falls back to a guess, from the study's species or else from the gene identifiers (human when they give no hint). If STRING recognises none of your genes, the message names the organism it asked about: check the **Species** you chose when launching the analysis. To check key interactions directly, use **Open in STRING** on the gene sheet.

## Database lookup

On a comparison's reading page, under question 1, **Database lookup** sends a list of genes to STRING's own enrichment service.

1. Paste your genes, one per line or separated by commas.
2. Choose the **Organism**: human (default), mouse, rat, zebrafish, fly, *C. elegans* or yeast.
3. Click **Run STRING enrichment**.

Results cover GO, KEGG, Reactome and WikiPathways. The screen shows the first 200 terms; the CSV export has them all. Use it as an independent check of GenoLens' own enrichment.
