---
title: Bookmarks and gene lists
description: Keep track of genes of interest and build reusable gene lists for signatures and enrichment.
category: collaboration
order: 20
---

# Bookmarks and gene lists

GenoLens has two ways to keep genes: **bookmarks**, to mark individual genes you want to come back to, and **gene lists**, to save a set of genes you want to reuse.

## Bookmarks

A bookmark marks one gene in one study, with your notes.

**To bookmark a gene**, click the star (**Bookmark**) next to it in the gene table of the **Genes** view, in the table of the **Processes** view or on the gene sheet. To bookmark a whole selection, click **Bookmark all** on the selection card of the volcano view.

**To see your bookmarks**, open the study page, open the **Saved genes** panel and look under **Bookmarks**. For each gene you can:

- add **notes**, such as *validated by qPCR* or *check isoform*;
- add **tags** to group genes (*candidate*, *to validate*, *literature*…);
- give it a colour.

Export your bookmarks as CSV or JSON.

Bookmarks are **private**: other members of the study do not see them.

## Gene lists

A gene list is a named set of genes in a study.

**To create one from a selection**, click **Open the volcano**, select genes (shift-click or lasso), type a name under **Gene list name** in the selection card and click **Save list**.

**To create one by hand**, open the **Saved genes** panel of the study page, go to **Gene lists** and click **New List**. The form is titled **Create New Gene List**:

- **Name**, for example *Interferon response*;
- **Description**, optional;
- the genes, one per line;
- a **Color**;
- **Make public** makes the list visible to the other members of the study. Without it, only you see it.

Lists can be edited, renamed, deleted and exported as CSV or JSON.

## What to do with a gene list

- **Score it** in each sample with the [signature score](/docs/apply-modules) (Scientific tools add-on).
- **Enrich it**: select its genes and click **Enrich these** (Pro plan).
- **Share it**: the address of a comparison page can carry a gene list. Anyone with access to the study who opens that link gets the same selection.

**Custom gene sets** (under **Saved genes**, Scientific tools add-on) are different: they are gene sets you add to the [GSEA](/docs/gsea) databases of the study, to test a published signature against your ranking. Without the add-on, that section tells you to ask an administrator to enable it.
