import {test,expect} from '@playwright/test';
import {adminFixture,login} from './admin-fixture.mjs';

async function fillRequired(page){
  for(const [label,value] of Object.entries({'Nome completo':'Pessoa Sintética','Endereço':'Rua sintética','Filiação':'Filiação sintética','Nacionalidade':'Brasileira','Cidade de nascimento':'São Paulo','Caso Jurídico':'Relato jurídico inteiramente sintético.'}))await page.getByRole('textbox',{name:label,exact:true}).fill(value);
  await page.getByRole('radio',{name:'Administrativo',exact:true}).check();
}

for(const width of [390,1280])test(`nascimento brasileiro, calendário e status privado INSS em ${width}px`,async({browser})=>{
  const context=await browser.newContext({viewport:{width,height:900},locale:'en-US',timezoneId:'Pacific/Honolulu',hasTouch:width===390,isMobile:width===390});
  try{
    const page=await context.newPage(),errors=[],sent=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/cadastro',async route=>{sent.push(route.request().postDataJSON());await route.fulfill({status:201,json:{message:'Cadastro realizado com sucesso!'}});});
    await page.goto('/');
    await expect(page.getByText('Acesso ao Meu INSS',{exact:true})).toHaveCount(0);
    const birth=page.getByRole('textbox',{name:'Data de nascimento Opcional',exact:true});
    await expect(birth).not.toHaveAttribute('required');await expect(birth).toHaveAttribute('placeholder','DD/MM/AAAA');
    const calendar=page.getByLabel('Calendário de data de nascimento',{exact:true});
    await expect(calendar).toHaveAttribute('type','date');await expect(calendar).toHaveAttribute('max',/^\d{4}-\d{2}-\d{2}$/);
    await calendar.evaluate(e=>{const original=e.showPicker.bind(e);e.showPicker=()=>{original();e.dataset.opened='true';};});
    await calendar.scrollIntoViewIfNeeded();if(width===390)await calendar.tap();else await calendar.click();
    await expect(calendar).toHaveAttribute('data-opened','true');await page.keyboard.press('Escape');
    await calendar.fill('2000-02-29');await expect(birth).toHaveValue('29/02/2000');
    await page.screenshot({path:`.local-tools/nascimento-cadastro-${width}.png`,fullPage:true});
    await fillRequired(page);
    for(const invalid of ['31022000','01019999']){await birth.fill(invalid);await page.getByRole('button',{name:'Enviar cadastro'}).click();await expect(birth).toHaveAttribute('aria-invalid','true');expect(sent.length).toBe(0);}
    for(const value of ['', '29022000']){
      await fillRequired(page);await birth.fill(value);if(value)await expect(birth).toHaveValue('29/02/2000');
      await page.getByRole('button',{name:'Enviar cadastro'}).click();await expect(page.locator('form').getByRole('status')).toContainText('Cadastro realizado com sucesso');
      expect(sent.at(-1).data_nascimento).toBe(value?'2000-02-29':'');expect(Object.hasOwn(sent.at(-1),'acesso_meu_inss')).toBe(false);
    }
    const {state}=await adminFixture(page);await login(page);
    const open=async()=>page.getByRole('button',{name:'Visualizar Cliente Sintética'}).click();await open();
    const drawer=page.getByRole('dialog',{name:'Cliente Sintética',exact:true});
    await expect(drawer.getByRole('button',{name:'Adicionar data de nascimento',exact:true})).toBeVisible();
    await expect(drawer.locator('.inss-access')).toContainText('Não informado');
    await drawer.getByRole('button',{name:'Adicionar data de nascimento',exact:true}).click();
    await drawer.getByRole('textbox',{name:'Data de nascimento Opcional',exact:true}).fill('29022000');
    page.once('dialog',d=>d.accept());await drawer.getByRole('button',{name:'Salvar informações',exact:true}).click();
    await expect(drawer.getByText('29/02/2000',{exact:true})).toBeVisible();expect(state.client.data_nascimento).toBe('2000-02-29');
    for(const [value,label] of [['pendente','Acesso pendente'],['disponibilizado','Acesso disponibilizado pelo cliente'],['','Não informado']]){
      await drawer.getByRole('button',{name:'Editar acesso ao Meu INSS',exact:true}).click();
      await drawer.getByRole('combobox',{name:'Acesso ao Meu INSS Opcional',exact:true}).selectOption(value);
      await expect(drawer.locator('input[type=password]')).toHaveCount(0);
      page.once('dialog',d=>d.accept());await drawer.getByRole('button',{name:'Salvar informações',exact:true}).click();
      await expect(drawer.locator('.inss-access').getByText(label,{exact:true})).toBeVisible();
      expect(state.client.acesso_meu_inss).toBe(value||null);expect(state.client.data_nascimento).toBe('2000-02-29');
    }
    await drawer.getByRole('button',{name:'Fechar detalhes'}).click();await page.reload();await open();await expect(drawer.getByText('29/02/2000',{exact:true})).toBeVisible();
    await drawer.getByRole('button',{name:'Editar data de nascimento',exact:true}).click();await drawer.getByRole('textbox',{name:'Data de nascimento Opcional',exact:true}).fill('01012000');
    await drawer.getByRole('button',{name:'Cancelar',exact:true}).click();expect(state.client.data_nascimento).toBe('2000-02-29');
    await drawer.getByRole('button',{name:'Editar data de nascimento',exact:true}).click();await drawer.getByRole('textbox',{name:'Data de nascimento Opcional',exact:true}).fill('');
    page.once('dialog',d=>d.accept());await drawer.getByRole('button',{name:'Salvar informações',exact:true}).click();await expect(drawer.getByRole('button',{name:'Adicionar data de nascimento',exact:true})).toBeVisible();
    expect(state.client.data_nascimento).toBeNull();
    expect(JSON.stringify(state.history.map(e=>e.detalhes))).not.toMatch(/2000-02-29|disponibilizado|pendente/);
    expect(await drawer.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`.local-tools/nascimento-inss-${width}.png`,fullPage:true});
    await drawer.locator('.inss-access').scrollIntoViewIfNeeded();await page.screenshot({path:`.local-tools/inss-detalhes-${width}.png`,fullPage:true});expect(errors).toEqual([]);
  }finally{await context.close();}
});

test('perfil Consulta vê informações mas não oferece edição de nascimento ou INSS',async({page})=>{
  const {state}=await adminFixture(page,{permission:'consulta'});state.client.data_nascimento='2000-02-29';state.client.acesso_meu_inss='pendente';
  await login(page);await page.getByRole('button',{name:'Visualizar Cliente Sintética'}).click();
  const drawer=page.getByRole('dialog',{name:'Cliente Sintética',exact:true});await expect(drawer.getByText('29/02/2000',{exact:true})).toBeVisible();await expect(drawer.locator('.inss-access')).toContainText('Acesso pendente');
  await expect(drawer.getByRole('button',{name:'Editar data de nascimento',exact:true})).toHaveCount(0);await expect(drawer.getByRole('button',{name:'Editar acesso ao Meu INSS',exact:true})).toHaveCount(0);
});
