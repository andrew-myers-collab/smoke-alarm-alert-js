'use strict';
// Command line: analyze, generate, demo. Exit codes as in the original.
const fs = require('node:fs');
const { EXPECTED, LATENCY_GOAL_S } = require('./expected');
const { analyzeFile, latencyS, formatText, dumps, pyFloat } = require('./report');
const { generate, joinPath } = require('./synth');
const { WavError } = require('./wav');

const USAGE = `usage: smokealert [-h] {analyze,generate,demo} ...

Find the T3 smoke alarm pattern in WAV files.

commands:
  analyze WAV [WAV ...] [--format {text,json}] [-o OUT]   run the detector on WAV files
  generate DIR [--seed SEED]                              write the synthetic WAV set
  demo                                                    generate, analyze and score the synthetic set
`;

class UsageError extends Error {}

// Split args into positionals and options. spec maps an option name to a parser.
function parseArgs(args, spec) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      pos.push(...args.slice(i + 1));
      break;
    }
    if (a === '-h' || a === '--help') {
      opts.help = true;
    } else if (a.length > 1 && a.startsWith('-')) {
      let name = a;
      let value = null;
      if (a.startsWith('--') && a.includes('=')) {
        name = a.slice(0, a.indexOf('='));
        value = a.slice(a.indexOf('=') + 1);
      } else if (!a.startsWith('--') && a.length > 2 && spec[a.slice(0, 2)]) {
        name = a.slice(0, 2);
        value = a.slice(2);
      }
      const parse = spec[name];
      if (!parse) throw new UsageError(`unrecognized arguments: ${a}`);
      if (value === null) {
        if (i + 1 >= args.length) throw new UsageError(`argument ${name}: expected one argument`);
        value = args[++i];
      }
      opts[name] = parse(name, value);
    } else {
      pos.push(a);
    }
  }
  return { pos, opts };
}

const oneOf = (choices) => (name, v) => {
  if (!choices.includes(v)) throw new UsageError(`argument ${name}: invalid choice: '${v}' (choose from ${choices.join(', ')})`);
  return v;
};
const anyText = (name, v) => v;
const integer = (name, v) => {
  if (!/^\s*[+-]?\d+\s*$/.test(v)) throw new UsageError(`argument ${name}: invalid int value: '${v}'`);
  return BigInt(v.trim());
};

function cmdAnalyze(pos, opts, io) {
  if (pos.length === 0) throw new UsageError('the following arguments are required: wav');
  const results = [];
  for (const path of pos) {
    try {
      results.push(analyzeFile(path));
    } catch (e) {
      if (!(e instanceof WavError) && e.code === undefined) throw e;
      io.err(`error: ${path}: ${e.message}\n`);
      return 2;
    }
  }
  const text = opts['--format'] === 'json' ? dumps({ files: results }) : results.map(formatText).join('\n');
  if (opts['-o'] !== undefined) {
    try {
      fs.writeFileSync(opts['-o'], text + '\n', 'utf8');
    } catch (e) {
      io.err(`error: ${opts['-o']}: ${e.message}\n`);
      return 2;
    }
  } else {
    io.out(text + '\n');
  }
  return results.some((r) => r.alert) ? 1 : 0;
}

// Return [got, expected, ok] as text for one demo file.
function check(name, r) {
  const got = r.alert ? `ALERT ${r.kind} at ${r.alert_time_s.toFixed(1)} s` : 'no alert';
  const exp = EXPECTED.get(name);
  return [got, exp ? `ALERT ${exp}` : 'no alert', r.kind === exp];
}

const pad = (s, n) => s.padEnd(n);

function runDemo(io, outDir = 'demo-out', seed = 7n) {
  generate(outDir, seed);
  let bad = 0;
  let lat = null;
  for (const name of EXPECTED.keys()) {
    const r = analyzeFile(joinPath(outDir, name));
    const [got, exp, ok] = check(name, r);
    if (!ok) bad++;
    io.out(`${pad(name, 22)} ${pad(got, 20)} expected ${pad(exp, 10)} ${ok ? 'OK' : 'MISMATCH'}\n`);
    if (name === 't3_3100_clean.wav') lat = latencyS(r);
  }
  const latOk = lat !== null && lat <= LATENCY_GOAL_S;
  io.out(`latency on t3_3100_clean.wav: ${pyFloat(lat)} s (goal <= ${LATENCY_GOAL_S.toFixed(0)} s)\n`);
  io.out(`${EXPECTED.size} file(s): ${EXPECTED.size - bad} OK, ${bad} mismatch\n`);
  return bad === 0 && latOk ? 0 : 1;
}

// Run the tool. argv has no node and script entries. Return the exit code.
function main(argv, io = {}) {
  io = {
    out: io.out || ((s) => process.stdout.write(s)),
    err: io.err || ((s) => process.stderr.write(s)),
  };
  try {
    const [cmd, ...rest] = argv;
    if (cmd === '-h' || cmd === '--help') {
      io.out(USAGE);
      return 0;
    }
    if (cmd === undefined) throw new UsageError('the following arguments are required: cmd');
    const specs = {
      analyze: { '--format': oneOf(['text', 'json']), '-o': anyText },
      generate: { '--seed': integer },
      demo: {},
    };
    if (!specs[cmd]) throw new UsageError(`argument cmd: invalid choice: '${cmd}' (choose from analyze, generate, demo)`);
    const { pos, opts } = parseArgs(rest, specs[cmd]);
    if (opts.help) {
      io.out(USAGE);
      return 0;
    }
    if (cmd === 'analyze') return cmdAnalyze(pos, opts, io);
    if (cmd === 'generate') {
      if (pos.length !== 1) throw new UsageError(pos.length ? `unrecognized arguments: ${pos.slice(1).join(' ')}` : 'the following arguments are required: dir');
      for (const file of generate(pos[0], opts['--seed'] ?? 7n)) io.out(file + '\n');
      return 0;
    }
    if (pos.length) throw new UsageError(`unrecognized arguments: ${pos.join(' ')}`);
    return runDemo(io);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    io.err(USAGE.split('\n')[0] + `\nsmokealert: error: ${e.message}\n`);
    return 2;
  }
}

module.exports = { main, runDemo, check };
