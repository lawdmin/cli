import { registerHooks } from 'node:module';
import { stdin, stderr } from 'node:process';

Object.defineProperty(stdin, 'isTTY', { value: true });
Object.defineProperty(stderr, 'isTTY', { value: true });
const prompts = `
  const answers = JSON.parse(process.env.TEST_ANSWERS);
  export function createInterface() {
    return { question: async () => {
      if (!answers.length) throw Error('Unexpected prompt');
      return answers.shift();
    }, close() {} };
  }`;
registerHooks({ resolve(name, context, next) {
  if (name === 'node:readline/promises') return { url: 'data:text/javascript,' + encodeURIComponent(prompts), shortCircuit: true };
  return next(name, context);
} });
