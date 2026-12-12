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

newer_than() {
  local target="$1"
  shift
  [ ! -e "$target" ] && return 0
  local src
  for src in "$@"; do
    [ -e "$src" ] && [ "$src" -nt "$target" ] && return 0
  done
  return 1
}

IRQ_BIN="$IRQ"
[ -e "$IRQ_BIN" ] || IRQ_BIN=$(command -v "$IRQ" || true)
STAMP_FILE="$OUT/.toolchain-stamp"
STAMP_VAL="$IRQ_BIN|$CC"
TOOLCHAIN_CHANGED=0
if [ ! -f "$STAMP_FILE" ] || [ "$(cat "$STAMP_FILE")" != "$STAMP_VAL" ]; then
  TOOLCHAIN_CHANGED=1
fi

shopt -s nullglob
RUNTIME_DEPS=("$ROOT/lang/runtime/irq_runtime.c" "$ROOT"/lang/runtime/*.h)
shopt -u nullglob

if [ "$TOOLCHAIN_CHANGED" -eq 1 ] || newer_than "$OUT/irq_runtime.o" "${RUNTIME_DEPS[@]}"; then
  "$CC" -O2 -fno-strict-aliasing -c "$ROOT/lang/runtime/irq_runtime.c" -o "$OUT/irq_runtime.o"
fi

export IRQ_STD_DIR="$ROOT/lang/std"
export IRQ_DOC_DIR="${IRQ_DOC_DIR:-$ROOT/doc/src}"
export IRQ_RUNTIME_O="$OUT/irq_runtime.o"
export IRQ

# 1. Compile the manifest itself (needs -lpthread for the runtime's pool).
# 2. Run it from `blog/`: `(dep doc #:path "../doc")` and every other relative
#    path in the manifest are relative to that directory.  The manifest links
#    `target/bin/blog`, folding in `#:link-flags "-lpthread"` and the `doc`
#    dependency's `-M doc=../doc/src`.
if [ "$TOOLCHAIN_CHANGED" -eq 1 ] || newer_than "$OUT/blog-manifest" \
    "$HERE/build.irq" "$ROOT/doc/build.irq" "$OUT/irq_runtime.o" "$IRQ_BIN"; then
  (
    cd "$HERE"
    IRQ_LD_EXTRA="-lpthread" "$IRQ" build.irq --build -o "$OUT/blog-manifest"
  )
fi

BLOG_DEPS=("$HERE/cli.irq" "$HERE/vocab.irq" "$HERE/build.irq" "$ROOT/doc/build.irq"
           "$OUT/irq_runtime.o" "$OUT/blog-manifest" "$IRQ_BIN")
while IFS= read -r -d '' f; do
  BLOG_DEPS+=("$f")
done < <(find "$HERE/builder" "$ROOT/doc/src" -name '*.irq' -print0)

if [ "$TOOLCHAIN_CHANGED" -eq 1 ] || newer_than "$OUT/bin/blog" "${BLOG_DEPS[@]}"; then
  (
    cd "$HERE"
    IRQ_LD_EXTRA="" "$OUT/blog-manifest"
  )
fi

printf '%s' "$STAMP_VAL" > "$STAMP_FILE"

# The builder's defaults (`blog/src` -> `blog/out`) are relative to the
# repository root, where the historical invocation ran.
cd "$ROOT"
exec "$OUT/bin/blog" "$@"
