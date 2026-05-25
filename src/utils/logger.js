/**
 * Terminal logger — colourful, structured output.
 */
import chalk from 'chalk';

const ICONS = {
  info:    chalk.blue('ℹ'),
  success: chalk.green('✔'),
  warn:    chalk.yellow('⚠'),
  error:   chalk.red('✖'),
  tool:    chalk.magenta('⚙'),
  agent:   chalk.cyan('🤖'),
  data:    chalk.white('📋'),
  email:   chalk.green('✉'),
};

export const log = {
  info   : (msg, ...args) => console.log(`${ICONS.info}  ${chalk.white(msg)}`, ...args),
  success: (msg, ...args) => console.log(`${ICONS.success}  ${chalk.green(msg)}`, ...args),
  warn   : (msg, ...args) => console.log(`${ICONS.warn}  ${chalk.yellow(msg)}`, ...args),
  error  : (msg, ...args) => console.error(`${ICONS.error}  ${chalk.red(msg)}`, ...args),

  agentStart: (name) =>
    console.log(`\n${ICONS.agent} ${chalk.cyan.bold(name)}`),

  toolCall: (name, input) => {
    const preview = name === 'web_search'
      ? chalk.grey(`"${input.query}"`)
      : chalk.grey(JSON.stringify(input).slice(0, 80) + '…');
    console.log(`  ${ICONS.tool} ${chalk.magenta(name)} ${preview}`);
  },

  toolResult: (name, result) => {
    if (name === 'web_search') {
      const n = result.results?.length ?? 0;
      const demo = result._demo ? chalk.yellow(' [demo]') : '';
      console.log(`     ${chalk.grey(`↳ ${n} result(s)${demo}`)}`);
    }
  },

  agentText: (text) => {
    // Print streaming text dimly
    process.stdout.write(chalk.grey(text));
  },

  section: (title) => {
    const line = '─'.repeat(60);
    console.log(`\n${chalk.bold.blue(line)}`);
    console.log(`${chalk.bold.blue('  ' + title)}`);
    console.log(`${chalk.bold.blue(line)}`);
  },

  blank: () => console.log(),
};
