/**
 * Driver de exemplo: interruptor em memória.
 * Serve de modelo para escrever drivers novos (veja README → "Escrevendo um driver").
 * Ativado com SMARTFRANK_EXAMPLE_DRIVER=1.
 */
import { z } from 'zod';
import { defineCapability, defineDriver } from '../../core/types';

export const exampleSwitch = defineDriver({
  type: 'example-switch',
  label: 'Interruptor de exemplo',
  category: 'switch',
  configSchema: z.object({}),
  events: ['state_changed'],
  capabilities: [
    defineCapability({
      name: 'set_power',
      description: 'Liga (isOn=true) ou desliga (isOn=false) o interruptor.',
      kind: 'action',
      input: z.object({ isOn: z.boolean().describe('true liga, false desliga') }),
      run: async (device, { isOn }) => ({
        success: true,
        message: `${device.name} ${isOn ? 'ligado' : 'desligado'}.`,
        state: { isOn },
      }),
    }),
    defineCapability({
      name: 'toggle',
      description: 'Inverte o estado atual do interruptor.',
      kind: 'action',
      input: z.object({}),
      run: async (device) => {
        const isOn = !device.state.isOn;
        return { success: true, message: `${device.name} ${isOn ? 'ligado' : 'desligado'}.`, state: { isOn } };
      },
    }),
  ],
});
