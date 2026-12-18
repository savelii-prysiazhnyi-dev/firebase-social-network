import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const getMock = vi.fn();
  const docMock = vi.fn(() => ({ get: getMock }));
  let controller: HealthController;

  beforeEach(async () => {
    vi.resetAllMocks();
    docMock.mockReturnValue({ get: getMock });

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: FirebaseAdminService,
          useValue: {
            firestore: { doc: docMock },
          },
        },
      ],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

  it('returns ok from liveness probe without touching Firestore', () => {
    expect(controller.health()).toEqual({ status: 'ok' });
    expect(docMock).not.toHaveBeenCalled();
  });

  it('returns ok from readiness probe when Firestore responds', async () => {
    getMock.mockResolvedValue({ exists: false });
    await expect(controller.ready()).resolves.toEqual({
      status: 'ok',
      firestore: 'up',
    });
  });

  it('throws 503 when Firestore fails', async () => {
    getMock.mockRejectedValue(new Error('unavailable'));
    await expect(controller.ready()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
