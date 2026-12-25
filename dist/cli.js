#!/usr/bin/env node
import { command, help } from './commands.js';
import { disclosure } from './venues/hyperliquid.js';
const argv = process.argv.slice(2);
if (argv.includes('--live'))
    process.stderr.write(disclosure + '\n');
try {
    if (!argv.length || argv.includes('--help') || argv.includes('-h'))
        process.stdout.write(help + '\n');
    else if (argv.length === 1 && argv[0] === '--version')
        process.stdout.write('0.1.0\n');
    else {
        const report = await command(argv);
        process.stdout.write(JSON.stringify(report, null, 2) + '\n');
        if ('results' in report && report.results?.some((r) => 'error' in r || !r.receivedBars))
            process.exitCode = 1;
    }
}
catch (e) {
    process.stderr.write((e instanceof Error ? e.message : 'Command failed') + '\n');
    process.exitCode = 1;
}
