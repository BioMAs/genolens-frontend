---
title: Finding your way around a comparison
description: The reading page of a comparison, with its five questions, its section menu, its expanded views and its gene and process sheets.
category: explore
order: 10
---

# Finding your way around a comparison

Each comparison, for example *Treated vs Control*, has its own reading page. To open one, click its name in the **Comparisons** table of the study page. You can also press **⌘K**, type part of the comparison's name and choose it, or click **Pick up where you left off** on Home.

## The header

The title is the comparison's name. Under it, one sentence says what is compared: the two conditions and their number of samples. The header also holds:

- **Thresholds: padj < …, |log2FC| > …**, the values that every count and chart on the page use. Click it to change them (see [What counts as a differentially expressed gene](/docs/deg-thresholds)).
- **Report layout** and the PDF report button, if your account has the Reporting add-on (see [Exports and PDF reports](/docs/exports-and-reports)).

## Five questions

The page opens on five questions, each with its answer in one line. Click one to jump to the part of the page that shows the evidence. Each part has one main figure and a few more tools.

| Question | The answer in one line | The part below it |
|---|---|---|
| **1. How many genes change?** | Genes up and down, out of the genes tested. | The volcano plot, with **Open the volcano**, **Heatmap**, **Method statistics**, **Custom charts** and **Database lookup**. |
| **2. Which genes matter most?** | The genes that rise and fall most. | The eight genes that rise most and the eight that fall most, with **All genes** and **Interaction network**. |
| **3. Which processes move?** | The process that rises and the one that falls. | The seven most significant processes, with **Every process** and **GSEA**. |
| **4. What does it mean biologically?** | The first sentence of the AI reading. | The **AI Biological Interpretation** (see [AI interpretation](/docs/ai-interpretation)). |
| **5. What can you apply it to?** | The skin claims that are supported. | Three applications: **Drug targets**, **Skin claims** and **Signature score** (see [Signature score, drug targets and CosmOmics](/docs/apply-modules)). |

Until the AI reading is written, answer 4 reads *Not written yet: open question 4 to write it*. Answer 4 comes with the note *Written by the model from answers 1 to 3*, because the model wrote it; the other answers are counted by GenoLens.

## The section menu

A menu on the left of the page lists its parts and follows your reading, with the part in view marked: **Answers**, **Gene counts**, **Top genes**, **Processes**, **Meaning** and **Applications**, with **Drug targets**, **Skin claims** and **Signature score** under Applications. Click an entry to jump to it. On a narrow window the menu folds into a **Sections** button at the bottom right.

## Expanded views

A button beside a part's title, or in the row of buttons under its figure, opens a tool in an **expanded view**: full-screen, above the page. Close it to go back to where you were.

| Under | Button | Expanded view |
|---|---|---|
| Question 1 | **Open the volcano** | **Volcano**: the plot with its selection card and the thresholds. |
| | **Heatmap** | **Heatmap**: the expression of the differential genes in every sample. |
| | **Method statistics** | **Methods**: the p-values of each method, side by side. |
| | **Custom charts** | **Charts**: your own PCA, UMAP or box plot. |
| | **Database lookup** | **Database lookup**: a STRING enrichment of a list of genes you paste. |
| Question 2 | **All genes** | **Genes**: the complete gene table, with its exports. |
| | **Interaction network** | **Interaction network**: your genes on the map of known protein interactions. |
| Question 3 | **Every process** | **Processes**: every enriched term, as charts and as a table. |
| | **GSEA** | **GSEA**: the ranked analysis of every gene. |
| Question 5 | **Rank targets** | **Drug targets** |
| | **Evidence table** | **Skin claims**: the full view of the claims. |
| | **Score samples** | **Signature score** |
| Header | **Report layout** | **Report layout**: your report branding. |

## Gene and process sheets

Click a gene and a **sheet** opens at the right of the page with everything GenoLens knows about it, including the same gene in the other comparisons of the study. You can click a symbol in the tables of question 2, a dot of the volcano plot, a row of the **Genes** view, or a gene inside a process sheet. [Volcano plot, gene table and gene sheets](/docs/volcano-and-gene-table) describes it.

Click a bar of question 3 and the sheet shows the process instead: its identifier, its FDR and its genes with their log2FC and adjusted p-value. **Select these genes** makes them your selection and opens the volcano on them.

On the page, a sheet does not block anything: you can keep reading beside it. Above an expanded view it becomes modal. **Esc** closes it.

## Parts you cannot open

- **A lock.** A part whose module is not in your plan is neither computed nor shown. A block with a lock replaces it. It names the missing module, for instance *Skin claims need the CosmOmics module*, and offers **Ask for access** to send a request (or **View plans** when what is missing is a plan). The section menu and the tool buttons, such as **GSEA**, carry a lock too. The answers say it as well: *The AI reading is not in your plan*, or *Skin claims need the CosmOmics module*. See [Plans, quotas and add-ons](/docs/plans-and-quotas).
- **No expression matrix.** **Heatmap**, **Custom charts** and **Signature score** work from the normalised expression of each sample. That matrix exists for analyses run in GenoLens. It is missing for results imported as a finished table of differential genes, and the view then says *No expression matrix*.

## Your selection follows you

A gene or a set of genes you select in the volcano plot also filters the gene table and seeds the interaction network. The thresholds you set apply to the counts, the volcano plot, the tables and the network together, and to the study's other comparisons.

The thresholds and the open gene are written into the page address. **Copy the URL to share the exact view** with a colleague who has access to the study: they will see the same gene at the same thresholds. A selection of several genes does not travel in the address: save it as a gene list instead (see [Bookmarks and gene lists](/docs/bookmarks-and-gene-lists)).
