# Irinquia blog builder

A static blog builder written in **irinquia**, plus the documentation/math DSL
used by ```` ```irqmath ```` fences.  Library and CLI are separate:

```
blog/
  src/                  site sources + static assets (CSS/JS stay here)
  builder/
    model.irq           HookState / HookCtx + state (de)serialisation
    docdsl.irq          compatibility shim over the `doc/` DSL
    markdown.irq        compatibility shim over `doc:markdown`
    page.irq            REPL-styled page shell and 404
    index.irq           timeline/catalog fragment writer (1926-byte pages)
    hooks.irq           Hook signature + default-hooks algebra
    build.irq           traversal, parallel jobs, index.irq override, CLI
  cli.irq               thin entry: blog-main + irq_parallel_worker
  build.irq             `(project ...)` manifest (dep doc, exe blog)
  build.sh              build the manifest, run it, then run the builder
```

## Build and run

From the repository root:

```sh
./blog/build.sh                 # build into blog/out, then run the builder
./blog/build.sh -c              # clean blog/out first
./blog/build.sh -f -j 8         # force everything, 8 workers
./blog/build.sh -i              # update index pages/fragments
./blog/build.sh --src DIR --out DIR
./blog/build.sh --help
```

`build.sh` compiles `lang/runtime/irq_runtime.c` into
`blog/target/irq_runtime.o`, then drives `blog/build.irq` (the `(project ...)`
flow):

```sh
cd blog && "$IRQ" build.irq --build -o target/blog-manifest && ./target/blog-manifest
```

The manifest declares `(dep doc #:path "../doc")`; the improved build DSL reads
`../doc/build.irq` and expands it to `-M doc=../doc/src`, and links
`target/bin/blog` with `#:link-flags "-lpthread"`.

`IRQ` defaults to `lang/target/bin/stage2` when that freshly bootstrapped
compiler exists (it carries the new driver/build DSL), else to
`lang/result/bin/irq`; override it with `IRQ=/path/to/irq`.

Outputs: `blog/out/index.html`, `blog/out/calc.html`,
`blog/out/lang/index.html`, `blog/out/lang/base.html`, `blog/out/404.html`,
`blog/out/index/*.html` (timeline `index.N.html` and `catalog.N.html` plus their
`count.txt`), `blog/out/timestamp.txt`,
and the copied assets (`style.css`, `highlight.css`, `index.js`).

## Architecture

A directory is built by `build.irq`'s `build-dir`:

1. if `<dir>/index.irq` exists it is compiled with `$IRQ` and run as
   `<bin> <dir> <out> <state-file>`; the file it writes is parsed as a
   `HookState` and returned to the parent;
2. otherwise every regular file becomes a job (`markdown` for `.md`, `asset`
   for everything else).  Jobs run through `std/par`'s bounded pthread pool:
   the entry defines `(define #:abi C [(irq_parallel_worker [ctx String] [i Int]) Int] ...)`
   and the runtime calls it by its link-time symbol; each worker reads its job
   file, runs `hook-run`, and writes `state.<i>` / `error.<i>` in its own job
   directory;
3. subdirectories are built recursively, then the `index` hook writes
   `index.html` when missing (never clobbering a real `index.md` page) and the
   timeline/catalog fragments.

All file/directory actions are one passive signature:

```scheme
(define-sig #:pub Hook
  [(hook-run [ctx HookCtx]) HookState])
```

`default-hooks` dispatches on `HookCtx.kind` (`markdown`, `asset`, `index`).
A different algebra can be installed with `with-alg`.  `HookState` carries
kind/src/out/title/author/keywords/description/meta/mtime; workers persist it and
the parent collects it for the directory's timeline/catalog.

## `irqmath` DSL

The DSL now lives in the sibling `doc/` repository (`doc:dsl`, `doc:output`,
`doc:math`, `doc:markdown`, `doc:katex`, `doc:html`); `blog/builder/docdsl.irq`
and `blog/builder/markdown.irq` are thin compatibility shims.  It implements two
contexts:

* document: raw text, `{doc}` groups, `$expr` evaluation, `\` at EOL as a TeX
  line break; identifiers/operators are formatted by the math tag, and Typst-
  style whitespace between terms becomes an explicit math space;
* evaluation: `(...)` calls, `#'(...)` lists, atoms, `{...}` document literals.

Injected math vocabulary: `to`, `bot`, `omega`, `Gamma`, `in`, `meet`, `lte`,
`land`, `inl`, `inr`, `absurd`, `fix`, `elam`, `elet`, `eelim`, `:`, `defsyn`,
`defrule`.  `defsyn` emits BNF, `defrule` emits `\dfrac{...}{...}` with the rule
name; `---` splits premises from the conclusion.  `$(define (defsyn ...) ...)`
is deliberately inert: defining `defsyn` with the `...` placeholder keeps the
built-in implementation.

Output is abstracted by `DocOutput`; the renderers live in separate modules:

* `doc:katex` — `katex-output`, KaTeX-compatible TeX (used by ```irqmath);
* `doc:html` — `html-output`, plain HTML (complete Markdown+DSL rendering).

This compiler resolves a module-root `DocOutput` instance to the program's last
`define-alg`, so a program imports only one renderer module (the KaTeX and HTML
golden tests are separate executables in `doc/tests/`).

The builder emits the flow structurally
(`.math-flow > .math-row > .math.display.math-item`); BNF items carry the
`data-stacked` TeX directly.  `blog/src/index.js` only renders each `.math`
element with KaTeX and swaps a BNF to `data-stacked` when it overflows — it does
not parse or split TeX strings.

## Frontend

`blog/src/` holds the vanilla CSS/JS assets; the builder copies them as ordinary
assets:

* `style.css` — responsive light/dark REPL transcript theme (`> ` prompts,
  `'( ... )` result boxes, `#:meta` lines, breadcrumbs, tables, line-numbered
  code, KaTeX display math);
* `highlight.css` — pandoc/skylighting-style token colours;
* `index.js` — renders `.math` elements with KaTeX, and fetches
  `/index/<dir>/{index,catalog}.N.html` + `count.txt` for the timeline/catalog
  switcher and prev/next paging (no framework, no build step).


## Compiler notes / workarounds

* The packaged stage 2 in `lang/result` predates `#:of` binding annotations, so
  the builder and the three new `std` modules avoid `#:of` (they use `(: expr T)`
  where inference needs a pin).  A freshly bootstrapped stage 2 accepts both.
* `(fn:ptr ...)` in the current compiler materialises a `{fn, env}` closure
  thunk rather than a bare C pointer, and the self-hosted compiler does not
  parse `(fn #:abi C ...)` parameter types.  `std/par` therefore uses a
  link-time worker symbol: the entry defines
  `(define #:abi C [(irq_parallel_worker [ctx String] [i Int]) Int] ...)`, and
  the runtime calls it weakly (`irq_par_for`).  The runtime also exports the
  explicit C form `irq_par_for_fn(n, jobs, fn, ctx)`.
* Some `let` bindings of projected record values are not visible later in the
  same binding list in this compiler; the hooks/DSL code keeps such values in
  helper functions or accesses fields inline.
* The module-root `DocOutput` algebra is the last `define-alg` in the module;
  `katex-output` is kept last on purpose (see `docdsl.irq`).
