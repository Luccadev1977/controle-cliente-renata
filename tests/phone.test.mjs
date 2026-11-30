import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, maskPhone, whatsappUrl } from '../src/lib/phone.ts';
import { validateClient } from '../src/lib/clientes.ts';

test('telefone opcional normaliza fixo, celular, DDD 55 e prefixo internacional sem truncar', () => {
  for (const [input, digits, formatted] of [
    ['', '', ''], ['(11) 2345-6789', '1123456789', '(11) 2345-6789'],
    ['(11) 99999-0000', '11999990000', '(11) 99999-0000'],
    ['(11) 99999-9999', '11999999999', '(11) 99999-9999'],
    ['+55 (11) 99999-0000', '11999990000', '(11) 99999-0000'],
    ['55999990000', '55999990000', '(55) 99999-0000'],
  ]) {
    assert.equal(normalizePhone(input), digits);
    assert.equal(maskPhone(input), formatted);
    const result = validateClient({ telefone: input }, true);
    assert.equal(result.valid, true); assert.equal(result.data.telefone, digits);
  }
  assert.equal(validateClient({ telefone: null }, true).valid, true);
  for (const value of ['123', '00123456789', '1181234567', '119999900001', 'abc11999990000', '11999990000?text=privado']) {
    assert.equal(normalizePhone(value), null);
    assert.ok(validateClient({ telefone: value }, true).errors.telefone);
    assert.equal(whatsappUrl(value), null);
  }
  assert.equal(maskPhone('119999900001'), '119999900001');
});

test('WhatsApp usa somente celular válido no formato internacional, sem mensagem ou parâmetros', () => {
  assert.equal(whatsappUrl('(11) 99999-0000'), 'https://wa.me/5511999990000');
  assert.equal(whatsappUrl('+55 (55) 99999-0000'), 'https://wa.me/5555999990000');
  for (const value of [undefined, null, '', '1123456789', '11999', 'javascript:alert(1)']) assert.equal(whatsappUrl(value), null);
});
