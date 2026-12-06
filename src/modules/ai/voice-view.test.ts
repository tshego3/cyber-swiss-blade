import { describe, expect, it } from 'vitest';
import { microphoneError } from './voice-view';

describe('microphone errors', () => {
  it('tells a missing, busy, and blocked microphone apart', () => {
    expect(microphoneError(new DOMException('', 'NotFoundError')).message).toContain('No microphone was found');
    expect(microphoneError(new DOMException('', 'NotReadableError')).message).toContain('in use by another app');
    expect(microphoneError(new DOMException('', 'NotAllowedError')).message).toContain('did not allow the microphone');
    expect(microphoneError('unknown').message).toContain('did not allow the microphone');
  });
});
