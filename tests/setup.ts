import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';

const unexpectedErrors: string[] = [];

const handleUnhandledRejection = (reason: unknown): void => {
  const message = reason instanceof Error ? reason.message : String(reason);
  unexpectedErrors.push(`Unhandled promise rejection: ${message}`);
};

process.on('unhandledRejection', handleUnhandledRejection);

beforeEach(() => {
  unexpectedErrors.length = 0;

  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    unexpectedErrors.push(`Unexpected console.error: ${args.map(String).join(' ')}`);
  });

  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    unexpectedErrors.push(`Unexpected console.warn: ${args.map(String).join(' ')}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();

  if (unexpectedErrors.length > 0) {
    const details = unexpectedErrors.join('\n');
    unexpectedErrors.length = 0;
    throw new Error(`Test failed due to unexpected runtime/console errors:\n${details}`);
  }
});
