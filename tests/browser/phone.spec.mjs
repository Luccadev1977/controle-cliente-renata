import {test, expect} from '@playwright/test';
import {adminFixture, login} from './admin-fixture.mjs';

for (const width of [390,1280]) {
  test(`telefone no cadastro e detalhes, máscara, edição e WhatsApp em ${width}px`,async({browser})=>{
    const context=await browser.newContext({viewport:{width,height:900},hasTouch:width===390,isMobile:width===390});
    try {
      const page=await context.newPage();const submitted=[];
      await page.route('**/api/cadastro',async route=>{
        submitted.push(route.request().postDataJSON());await route.fulfill({status:201,json:{message:'Cadastro realizado com sucesso!'}});
      });
      await page.goto('/');
      const phone=page.getByRole('textbox',{name:'Telefone / WhatsApp Opcional',exact:true});
      await expect(phone).toHaveAttribute('type','tel');await expect(phone).not.toHaveAttribute('required');
      for(const value of ['', '1123456789', '11999990000']) {
        for(const [label,text] of Object.entries({'Nome completo':'Pessoa Sintética','Endereço':'Endereço sintético','Filiação':'Filiação sintética','Nacionalidade':'Brasileira','Cidade de nascimento':'São Paulo','Caso Jurídico':'Relato jurídico inteiramente sintético.'})) await page.getByRole('textbox',{name:label,exact:true}).fill(text);
        await page.getByRole('radio',{name:'Administrativo',exact:true}).check();
        if(value==='11999990000') {
          await phone.fill('123');await page.getByRole('button',{name:'Enviar cadastro'}).click();
          await expect(phone).toHaveAttribute('aria-invalid','true');expect(submitted.length).toBe(2);
        }
        await phone.fill(value);
        if(value) await expect(phone).toHaveValue(value.length===10?'(11) 2345-6789':'(11) 99999-0000');
        await page.getByRole('button',{name:'Enviar cadastro'}).click();
        await expect(page.locator('form').getByRole('status')).toContainText('Cadastro realizado com sucesso');
        expect(submitted.at(-1).telefone).toBe(value);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      }
      const {state}=await adminFixture(page);await login(page);
      const open=async()=>{await page.getByRole('button',{name:'Visualizar Cliente Sintética'}).click();};
      await open();const drawer=page.getByRole('dialog',{name:'Cliente Sintética',exact:true});
      const contact=drawer.locator('.phone-contact');
      await expect(contact.getByText('Não informado',{exact:true})).toBeVisible();
      await expect(drawer.getByRole('link',{name:'Conversar no WhatsApp'})).toHaveCount(0);
      for(const [value,button] of [['11999990000','Adicionar telefone'],['1123456789','Editar telefone'],['','Editar telefone']]) {
        await drawer.getByRole('button',{name:button,exact:true}).click();
        const edit=drawer.getByRole('textbox',{name:'Telefone / WhatsApp Opcional',exact:true});
        await edit.fill(value);page.once('dialog',d=>d.accept());
        await drawer.getByRole('button',{name:'Salvar informações',exact:true}).click();
        await expect(drawer.getByRole('button',{name:value?'Editar telefone':'Adicionar telefone',exact:true})).toBeVisible();
        expect(state.client.telefone).toBe(value||null);
        const whatsapp=drawer.getByRole('link',{name:'Conversar no WhatsApp'});
        if(value.length===11) {
          await expect(whatsapp).toHaveAttribute('href','https://wa.me/5511999990000');
          await expect(whatsapp).toHaveAttribute('target','_blank');
          await expect(whatsapp).toHaveAttribute('rel','noopener noreferrer');
          // Intercepta a navegação; nenhum contato ou mensagem é enviado ao WhatsApp.
          let target;
          await context.route('https://wa.me/**',async route=>{target=route.request().url();await route.fulfill({contentType:'text/html',body:'Destino sintético interceptado'});});
          const popup=context.waitForEvent('page');await whatsapp.click();const tab=await popup;await tab.waitForLoadState();
          expect(target).toBe('https://wa.me/5511999990000');await tab.close();await context.unroute('https://wa.me/**');
        } else await expect(whatsapp).toHaveCount(0);
        await drawer.getByRole('button',{name:'Fechar detalhes'}).click();await page.reload();await open();
        if(value) await expect(contact.getByText(value.length===10?'(11) 2345-6789':'(11) 99999-0000',{exact:true})).toBeVisible();
        else await expect(contact.getByText('Não informado',{exact:true})).toBeVisible();
        expect(await drawer.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
      }
      await drawer.getByRole('button',{name:'Adicionar telefone',exact:true}).click();
      await drawer.getByRole('textbox',{name:'Telefone / WhatsApp Opcional',exact:true}).fill('11999990000');
      await drawer.getByRole('button',{name:'Cancelar',exact:true}).click();expect(state.client.telefone).toBeNull();
      await page.screenshot({path:`.local-tools/telefone-${width}.png`,fullPage:true});
    } finally { await context.close(); }
  });
}
