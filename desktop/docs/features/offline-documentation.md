# Offline documentation
<!-- group: Documents and data -->

Tools > Documentation holds every guide in this set, bundled with the app. It works without a network.

## Using it

- The **sidebar** lists the articles by group.
- The **search** box looks through titles and full text. Matching words are highlighted. Turn on **Regex** to search with a pattern.
- The **table of contents** on the right jumps to a section.
- Links between articles open inside the app. Links to websites open in your browser.

Open it from the palette with **Open documentation**. The palette also has one entry per article.

## Markdown

Articles, the changelog and extension descriptions are rendered by one safe renderer. It supports headings, emphasis, links, lists, code, tables, quotes and task lists. It does not run HTML, scripts or event handlers. Links open only for `http` and `https`. Pictures load only from this app or from image data. Tools > Markdown preview lets you try it.

## Self-check

Tools > Self-check runs four real reads (settings, engine, automation, storage). A failed step shows the reason with **Retry from here** and **Copy details**. Steps that passed are not repeated ([start-up and fail safes](start-up-and-fail-safes.md)).

## Where the files are

Each article is a Markdown file in `desktop/docs/features/`. See [getting started](getting-started.md).
