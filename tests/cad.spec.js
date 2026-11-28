import {test,expect} from '@playwright/test';
async function start(page){await page.goto('/');await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});await page.locator('#sketch').click();await page.locator('#xy').click();await page.locator('#finishSketch').click();await page.locator('#apply').click();await expect(page.locator('#timeline button')).toHaveCount(1);await expect(page.locator('#bodyTree')).toHaveText('Modèle actif')}
test('rectangle, twelve BRep edges, fillet, native and STEP export',async({page})=>{
 await start(page);await page.locator('#fillet').click();await expect(page.locator('#edges button')).toHaveCount(12);
 await page.locator('#all').click();await expect(page.locator('#count')).toHaveText('12 arête(s)');await page.locator('#apply').click();await expect(page.locator('#timeline button')).toHaveCount(2);
 const native=page.waitForEvent('download');await page.locator('#save').click();expect((await native).suggestedFilename()).toBe('projet.atelier360');
 const step=page.waitForEvent('download');await page.locator('#step').click();expect((await step).suggestedFilename()).toBe('piece.step');
 await page.locator('#undo').click();await expect(page.locator('#timeline button')).toHaveCount(1);
 await page.locator('#chamfer').click();await page.locator('#all').click();await page.locator('#apply').click();await expect(page.locator('#timeline button')).toHaveCount(2);
});
test('select a real planar face and cut a circle',async({page})=>{
 await start(page);await page.locator('[data-view=top]').click();await page.waitForTimeout(500);await page.locator('#sketch').click();
 const b=await page.locator('#view canvas').boundingBox();await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
 await expect(page.locator('#shape')).toBeVisible();await page.locator('#shape').selectOption('circle');await page.locator('#w').fill('12');await page.locator('#finishSketch').click();await page.locator('#mode').selectOption('cut');await page.locator('#depth').fill('25');await page.locator('#apply').click();await expect(page.locator('#timeline button')).toHaveCount(2);
 const stl=page.waitForEvent('download');await page.locator('#stl').click();expect((await stl).suggestedFilename()).toBe('piece.stl');
});

test('installed app files include the CAD engine for offline use',async({page,context})=>{
 await page.goto('/');
 await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:30000}).toBe(true);
 await context.setOffline(true);
 try {
  await page.reload();
  await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});
  await page.locator('#sketch').click();
  await page.locator('#xy').click();
  await page.locator('#finishSketch').click();
  await page.locator('#apply').click();
  await expect(page.locator('#bodyTree')).toHaveText('Modèle actif');
 } finally {
  await context.setOffline(false);
 }
});

test('create and edit a revolution from a sketch',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});
 await page.locator('#sketch').click();
 await page.locator('#xz').click();
 await page.getByRole('group',{name:'Volume'}).getByRole('button',{name:'Révolution'}).click();
 await page.locator('#apply').click();
 await expect(page.locator('#notice')).toContainText('L’axe traverse le profil');
 await page.locator('#axis-offset').fill('-30');
 await page.locator('#apply').click();
 await expect(page.locator('#timeline button')).toHaveText('1 · Révolution 360°');
 await page.locator('#timeline button').click();
 await page.locator('#finishSketch').click();
 await expect(page.locator('#axis-offset')).toHaveValue('-30');
 await page.locator('#angle').fill('180');
 await page.locator('#apply').click();
 await expect(page.locator('#timeline button')).toHaveText('1 · Révolution 180°');
 await expect(page.locator('#bodyTree')).toHaveText('Modèle actif');
});

test('extrusion direction is retained when editing',async({page})=>{
 await start(page);
 await page.locator('#timeline button').click();
 await page.locator('#finishSketch').click();
 await page.locator('#direction').selectOption('symmetric');
 await expect(page.locator('#depth-label')).toHaveText('Distance totale');
 await page.locator('#apply').click();
 await expect(page.locator('#panel')).not.toContainText('Distance totale');
 await page.locator('#timeline button').click();
 await page.locator('#finishSketch').click();
 await expect(page.locator('#direction')).toHaveValue('symmetric');
 await page.locator('#direction').selectOption('reverse');
 await page.locator('#apply').click();
 await expect(page.locator('#direction')).toHaveCount(0);
});

test('extrude triangle, diamond and hexagon profiles',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});
 for(const [shape,edges] of [['triangle',9],['diamond',12],['hexagon',18]]){
  await page.locator('#sketch').click();
  await page.locator('#xy').click();
  await page.locator('#shape').selectOption(shape);
  await page.locator('#finishSketch').click();
  await page.locator('#apply').click();
  await expect(page.locator('#timeline button')).toHaveCount(1);
  await page.locator('#fillet').click();
  await expect(page.locator('#edges button')).toHaveCount(edges);
  await page.locator('#undo').click();
 }
});

test('edit size and position from the 2D drawing dimensions',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});
 await page.locator('#sketch').click();
 await page.locator('#xy').click();
 await expect(page.locator('#dimension-w')).toHaveText('60 mm');
 page.once('dialog',dialog=>dialog.accept('42,5'));
 await page.locator('#dimension-w').click();
 await expect(page.locator('#w')).toHaveValue('42.5');
 page.once('dialog',dialog=>dialog.accept('-12'));
 await page.locator('#dimension-u').click();
 await expect(page.locator('#u')).toHaveValue('-12');
 await expect(page.locator('#dimension-u')).toHaveText('U -12 mm');
 await page.locator('#shape').selectOption('circle');
 await expect(page.locator('#dimension-d')).toBeHidden();
 await expect(page.locator('#dimension-w')).toHaveText('⌀ 42,5 mm');
 await page.locator('#finishSketch').click();
 await expect(page.locator('#dimension-w')).toBeHidden();
 await page.locator('#apply').click();
 await expect(page.locator('#bodyTree')).toHaveText('Modèle actif');
});

test('align a sketch with the projected model center',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#status')).toHaveText('OpenCascade prêt',{timeout:90000});
 await page.locator('#sketch').click();
 await page.locator('#xy').click();
 await expect(page.locator('#align-center')).toBeHidden();
 await page.locator('#u').fill('15');
 await page.locator('#v').fill('-8');
 await page.locator('#finishSketch').click();
 await page.locator('#apply').click();
 await page.locator('#sketch').click();
 await page.locator('#xy').click();
 await page.locator('#align-center').click();
 await expect(page.locator('#u')).toHaveValue('15');
 await expect(page.locator('#v')).toHaveValue('-8');
 await expect(page.locator('#dimension-u')).toHaveText('U 15 mm');
 await expect(page.locator('#dimension-v')).toHaveText('V -8 mm');
});
