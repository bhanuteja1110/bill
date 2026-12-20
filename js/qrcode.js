/* =========================================================
   Minimal Pure-JS QR Code Generator (ISO/IEC 18004, Byte Mode, ECC-M)
   Outputs crisp inline SVG — zero external dependencies, offline-safe.
   ========================================================= */
(function (global) {
  "use strict";

  // Galois Field GF(256) with primitive polynomial 0x11D
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      EXP[j] = EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function polyMul(p, q) {
    var res = new Array(p.length + q.length - 1).fill(0);
    for (var i = 0; i < p.length; i++) {
      for (var j = 0; j < q.length; j++) {
        res[i + j] ^= gfMul(p[i], q[j]);
      }
    }
    return res;
  }

  function generatorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      poly = polyMul(poly, [1, EXP[i]]);
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    var gen = generatorPoly(ecCount);
    var msg = data.slice();
    for (var i = 0; i < ecCount; i++) msg.push(0);
    for (var j = 0; j < data.length; j++) {
      var coef = msg[j];
      if (coef !== 0) {
        for (var k = 0; k < gen.length; k++) {
          msg[j + k] ^= gfMul(gen[k], coef);
        }
      }
    }
    return msg.slice(data.length);
  }

  // Version parameters for Error Correction Level M (Versions 1 to 10)
  // [totalCodewords, ecPerBlock, blocksGroup1, dataPerBlockG1, blocksGroup2, dataPerBlockG2, alignmentCenters]
  var VERSIONS_M = [
    null,
    [26, 10, 1, 16, 0, 0, []],
    [44, 16, 1, 28, 0, 0, [6, 18]],
    [70, 26, 1, 44, 0, 0, [6, 22]],
    [100, 18, 2, 32, 0, 0, [6, 26]],
    [134, 24, 2, 43, 0, 0, [6, 30]],
    [172, 16, 4, 27, 0, 0, [6, 34]],
    [196, 18, 4, 31, 0, 0, [6, 22, 38]],
    [242, 22, 2, 38, 2, 39, [6, 24, 42]],
    [292, 22, 3, 36, 2, 37, [6, 26, 46]],
    [346, 26, 4, 43, 1, 44, [6, 28, 50]]
  ];

  // Format info strings for EC Level M (00), masks 0..7 (precomputed BCH(15,5) XOR 0x5412)
  var FORMAT_M = [
    0x5412, 0x5125, 0x5e7c, 0x5b4b,
    0x45f9, 0x40ce, 0x4f97, 0x4aa0
  ];

  // Version info strings for versions 7..10 (BCH(18,6))
  var VERSION_INFO = {
    7: 0x07c94,
    8: 0x085bc,
    9: 0x09a99,
    10: 0x0a4d3
  };

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else {
        bytes.push(
          0xe0 | (code >> 12),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      }
    }
    return bytes;
  }

  function chooseVersion(byteLen) {
    for (var v = 1; v < VERSIONS_M.length; v++) {
      var spec = VERSIONS_M[v];
      var dataCodewords = spec[2] * spec[3] + spec[4] * spec[5];
      var countBits = v <= 9 ? 8 : 16;
      var totalBits = 4 + countBits + byteLen * 8;
      if (totalBits <= dataCodewords * 8) {
        return v;
      }
    }
    return -1;
  }

  function buildDataBits(bytes, version) {
    var spec = VERSIONS_M[version];
    var dataCodewords = spec[2] * spec[3] + spec[4] * spec[5];
    var countBits = version <= 9 ? 8 : 16;
    var bits = [];

    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }

    // Mode indicator: Byte mode = 0100
    pushBits(4, 4);
    pushBits(bytes.length, countBits);
    for (var i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }

    // Terminator (up to 4 zero bits)
    var maxBits = dataCodewords * 8;
    var termLen = Math.min(4, maxBits - bits.length);
    for (var t = 0; t < termLen; t++) bits.push(0);

    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    // Convert to bytes
    var codewords = [];
    for (var b = 0; b < bits.length; b += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[b + k];
      codewords.push(val);
    }

    // Pad bytes 0xEC, 0x11 alternating
    var padToggle = true;
    while (codewords.length < dataCodewords) {
      codewords.push(padToggle ? 0xec : 0x11);
      padToggle = !padToggle;
    }

    return codewords;
  }

  function interleaveBlocks(dataCodewords, version) {
    var spec = VERSIONS_M[version];
    var ecPerBlock = spec[1];
    var g1Count = spec[2];
    var g1Data = spec[3];
    var g2Count = spec[4];
    var g2Data = spec[5];

    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;

    for (var i = 0; i < g1Count; i++) {
      var blk1 = dataCodewords.slice(offset, offset + g1Data);
      offset += g1Data;
      dataBlocks.push(blk1);
      ecBlocks.push(rsEncode(blk1, ecPerBlock));
    }
    for (var j = 0; j < g2Count; j++) {
      var blk2 = dataCodewords.slice(offset, offset + g2Data);
      offset += g2Data;
      dataBlocks.push(blk2);
      ecBlocks.push(rsEncode(blk2, ecPerBlock));
    }

    var result = [];
    var maxDataLen = Math.max(g1Data, g2Data);
    for (var d = 0; d < maxDataLen; d++) {
      for (var b = 0; b < dataBlocks.length; b++) {
        if (d < dataBlocks[b].length) result.push(dataBlocks[b][d]);
      }
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var eb = 0; eb < ecBlocks.length; eb++) {
        result.push(ecBlocks[eb][e]);
      }
    }
    return result;
  }

  function createMatrix(size) {
    var m = new Array(size);
    for (var r = 0; r < size; r++) {
      m[r] = new Array(size).fill(null);
    }
    return m;
  }

  function placeFinder(matrix, isFunc, top, left) {
    var size = matrix.length;
    for (var r = -1; r <= 7; r++) {
      for (var c = -1; c <= 7; c++) {
        var rr = top + r;
        var cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        var inBorder = r === 0 || r === 6 || c === 0 || c === 6;
        var inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        var inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        matrix[rr][cc] = inOuter && (inBorder || inCenter) ? 1 : 0;
        isFunc[rr][cc] = true;
      }
    }
  }

  function placeAlignment(matrix, isFunc, cr, cc) {
    for (var r = -2; r <= 2; r++) {
      for (var c = -2; c <= 2; c++) {
        var dist = Math.max(Math.abs(r), Math.abs(c));
        matrix[cr + r][cc + c] = dist === 2 || dist === 0 ? 1 : 0;
        isFunc[cr + r][cc + c] = true;
      }
    }
  }

  function placeFunctionPatterns(matrix, isFunc, version) {
    var size = matrix.length;
    placeFinder(matrix, isFunc, 0, 0);
    placeFinder(matrix, isFunc, 0, size - 7);
    placeFinder(matrix, isFunc, size - 7, 0);

    // Alignment patterns
    var centers = VERSIONS_M[version][6];
    for (var i = 0; i < centers.length; i++) {
      for (var j = 0; j < centers.length; j++) {
        var r = centers[i];
        var c = centers[j];
        if (isFunc[r][c]) continue;
        placeAlignment(matrix, isFunc, r, c);
      }
    }

    // Timing patterns
    for (var t = 8; t < size - 8; t++) {
      if (!isFunc[6][t]) {
        matrix[6][t] = t % 2 === 0 ? 1 : 0;
        isFunc[6][t] = true;
      }
      if (!isFunc[t][6]) {
        matrix[t][6] = t % 2 === 0 ? 1 : 0;
        isFunc[t][6] = true;
      }
    }

    // Dark module
    matrix[size - 8][8] = 1;
    isFunc[size - 8][8] = true;

    // Reserve format info areas
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        isFunc[8][f] = true;
        isFunc[f][8] = true;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      isFunc[8][size - 1 - f2] = true;
      isFunc[size - 1 - f2][8] = true;
    }

    // Version info areas (version >= 7)
    if (version >= 7) {
      var vInfo = VERSION_INFO[version];
      for (var bit = 0; bit < 18; bit++) {
        var val = (vInfo >>> bit) & 1;
        var vr = Math.floor(bit / 3);
        var vc = size - 11 + (bit % 3);
        matrix[vr][vc] = val;
        isFunc[vr][vc] = true;
        matrix[vc][vr] = val;
        isFunc[vc][vr] = true;
      }
    }
  }

  function placeDataBits(matrix, isFunc, codewords) {
    var size = matrix.length;
    var bits = [];
    for (var i = 0; i < codewords.length; i++) {
      for (var b = 7; b >= 0; b--) {
        bits.push((codewords[i] >>> b) & 1);
      }
    }

    var bitIdx = 0;
    var upward = true;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var row = upward ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (!isFunc[row][c]) {
            matrix[row][c] = bitIdx < bits.length ? bits[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function writeFormatInfo(matrix, mask) {
    var size = matrix.length;
    var fmt = FORMAT_M[mask];
    // Bit 14 (MSB) to bit 0 (LSB)
    var bits = [];
    for (var i = 0; i < 15; i++) {
      bits.push((fmt >>> i) & 1);
    }

    // Around top-left finder
    var coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    // Split between bottom-left and top-right
    var coords2 = [
      [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
      [size - 5, 8], [size - 6, 8], [size - 7, 8],
      [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
      [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
    ];

    for (var k = 0; k < 15; k++) {
      var bitVal = bits[14 - k];
      matrix[coords1[k][0]][coords1[k][1]] = bitVal;
      matrix[coords2[k][0]][coords2[k][1]] = bitVal;
    }
  }

  function scoreMask(matrix) {
    var size = matrix.length;
    var penalty = 0;

    // Rule 1: 5+ consecutive same color in row/col
    for (var r = 0; r < size; r++) {
      var runRow = 1;
      var runCol = 1;
      for (var c = 1; c < size; c++) {
        if (matrix[r][c] === matrix[r][c - 1]) {
          runRow++;
          if (runRow === 5) penalty += 3;
          else if (runRow > 5) penalty += 1;
        } else {
          runRow = 1;
        }
        if (matrix[c][r] === matrix[c - 1][r]) {
          runCol++;
          if (runCol === 5) penalty += 3;
          else if (runCol > 5) penalty += 1;
        } else {
          runCol = 1;
        }
      }
    }

    // Rule 2: 2x2 blocks
    for (var r2 = 0; r2 < size - 1; r2++) {
      for (var c2 = 0; c2 < size - 1; c2++) {
        var v = matrix[r2][c2];
        if (
          v === matrix[r2][c2 + 1] &&
          v === matrix[r2 + 1][c2] &&
          v === matrix[r2 + 1][c2 + 1]
        ) {
          penalty += 3;
        }
      }
    }

    // Rule 4: Dark/light ratio balance
    var dark = 0;
    for (var r4 = 0; r4 < size; r4++) {
      for (var c4 = 0; c4 < size; c4++) {
        if (matrix[r4][c4]) dark++;
      }
    }
    var pct = (dark * 100) / (size * size);
    penalty += Math.floor(Math.abs(pct - 50) / 5) * 10;

    return penalty;
  }

  function generateMatrix(text) {
    var bytes = toUtf8Bytes(String(text || ""));
    var version = chooseVersion(bytes.length);
    if (version < 0) return null;

    var size = version * 4 + 17;
    var dataCodewords = buildDataBits(bytes, version);
    var fullCodewords = interleaveBlocks(dataCodewords, version);

    var base = createMatrix(size);
    var isFunc = createMatrix(size);
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) isFunc[r][c] = false;
    }

    placeFunctionPatterns(base, isFunc, version);
    placeDataBits(base, isFunc, fullCodewords);

    var bestMatrix = null;
    var bestScore = Infinity;

    for (var mask = 0; mask < 8; mask++) {
      var candidate = base.map(function (row) { return row.slice(); });
      for (var mr = 0; mr < size; mr++) {
        for (var mc = 0; mc < size; mc++) {
          if (!isFunc[mr][mc] && maskBit(mask, mr, mc)) {
            candidate[mr][mc] ^= 1;
          }
        }
      }
      writeFormatInfo(candidate, mask);
      var s = scoreMask(candidate);
      if (s < bestScore) {
        bestScore = s;
        bestMatrix = candidate;
      }
    }
    return bestMatrix;
  }

  function toSvg(text, options) {
    var matrix = generateMatrix(text);
    if (!matrix) return "";
    var opts = options || {};
    var margin = opts.margin != null ? opts.margin : 2;
    var fg = opts.fg || "#0f172a";
    var bg = opts.bg || "#ffffff";
    var size = matrix.length;
    var viewBoxSize = size + margin * 2;
    var paths = [];

    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (matrix[r][c]) {
          paths.push("M" + (c + margin) + "," + (r + margin) + "h1v1h-1z");
        }
      }
    }

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      viewBoxSize + " " + viewBoxSize +
      '" shape-rendering="crispEdges" role="img" aria-label="UPI Payment QR Code">' +
      '<rect width="100%" height="100%" fill="' + bg + '"/>' +
      '<path d="' + paths.join("") + '" fill="' + fg + '"/>' +
      "</svg>"
    );
  }

  global.BillQR = {
    generateMatrix: generateMatrix,
    toSvg: toSvg
  };
})(window);
