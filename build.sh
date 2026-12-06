#!/usr/bin/env bash
# Build the blog builder through `blog/build.irq` (the `(project ...)` flow),
# then run it.  Usage: ./blog/build.sh [builder options]   (e.g. -c, -f, -i, -j 8)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
OUT="$HERE/target"
mkdir -p "$OUT/bin"

CC=${CC:-cc}
if [ -z "${IRQ:-}" ]; then
  # Prefer a freshly bootstrapped stage 2 (it carries the new driver/build
  # DSL); fall back to the packaged compiler.
  if [ -x "$ROOT/lang/target/bin/stage2" ]; then
    IRQ="$ROOT/lang/target/bin/stage2"
  else
    IRQ="$ROOT/lang/result/bin/irq"
  fi
fi
if [ ! -x "$IRQ" ]; then IRQ=$(command -v irq || true); fi
if [ -z "$IRQ" ]; then echo "blog: cannot find irq (set IRQ=...)" >&2; exit 1; fi

"$CC" -O2 -fno-strict-aliasing -c "$ROOT/lang/runtime/irq_runtime.c" -o "$OUT/irq_runtime.o"

export IRQ_STD_DIR="$ROOT/lang/std"
export IRQ_DOC_DIR="${IRQ_DOC_DIR:-$ROOT/doc/src}"
export IRQ_RUNTIME_O="$OUT/irq_runtime.o"
export IRQ

# 1. Compile the manifest itself (needs -lpthread for the runtime's pool).
# 2. Run it from `blog/`: `(dep doc #:path "../doc")` and every other relative
#    path in the manifest are relative to that directory.  The manifest links
#    `target/bin/blog`, folding in `#:link-flags "-lpthread"` and the `doc`
#    dependency's `-M doc=../doc/src`.
(
  cd "$HERE"
  IRQ_LD_EXTRA="-lpthread" "$IRQ" build.irq --build -o "$OUT/blog-manifest"
  IRQ_LD_EXTRA="" "$OUT/blog-manifest"
)

# The builder's defaults (`blog/src` -> `blog/out`) are relative to the
# repository root, where the historical invocation ran.
cd "$ROOT"
exec "$OUT/bin/blog" "$@"
