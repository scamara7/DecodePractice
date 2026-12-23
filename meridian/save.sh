#!/bin/bash
# copy the studio's sources (not caches, meshes or fonts) into the repo folder meridian/
S=/tmp/claude-0/s/640746637853/scratchpad/meridian; D=/home/user/DecodePractice/meridian; mkdir -p $D
cd $S && tar -cf - --exclude='__pycache__' --exclude='vendor' --exclude='*.nbi' --exclude='*.nbc' --exclude='*.so' --exclude='raw' --exclude='mesh.npz' --exclude='heights.npz' --exclude='cache' --exclude='node_modules' --exclude='*.exr' --exclude='*.blend' \
  BRIEF.md docs atelier brand/logo $(cd $S; find brand/explore -name 'best.svg' -o -path 'brand/explore/*' -name '*.py' -not -path '*/vendor/*' | tr '\n' ' ') $(ls designs/*.md) $(find designs -name 'art.py' -o -name 'notes.md' | grep -v _test | tr '\n' ' ') garments/lib garments/chain.sh $(ls garments/*/spec.json garments/*/trim.npz) studio.py mock.py save.sh | tar -xf - -C $D
ls $(readlink -f $S/fonts) | grep -i '\.ttf$' > $D/fonts.txt; du -sh $D
