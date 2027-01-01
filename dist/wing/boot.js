window.wingCast=import('./b2_sarah_field.js').then(async ({boot})=>{
  await window.installB2V5(boot)
  const v=window.B2V5
  if(!v?.clive?.battle||!v.sarah||!v.piper||v.state.all.length!==8||!v.api.captureGuard())
    throw Error('Medical Intake cast is incomplete')
})
