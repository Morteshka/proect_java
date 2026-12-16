# Windows PowerShell, локальная озвучка в WAV без воспроизведения.
$ErrorActionPreference = 'Stop'
$folder = New-Item -ItemType Directory -Force -Path "$PSScriptRoot/../target/trailer"
$voice = New-Object -ComObject SAPI.SpVoice
$voices = $voice.GetVoices('Language=419')
if (!$voices.Count) { throw 'Russian SAPI voice required' }
$voice.Voice = $voices.Item(0)
$lines = [ordered]@{
  live = 'Мы прерываем эфир. В городе объявлена чрезвычайная ситуация.'
  lab = 'У комплекса Амбрелла прорвано оцепление. На место вылетел отряд Старс.'
  report = 'Полиция перекрыла проспект. Заражённые уже у вокзала!'
  jet = 'Внимание! Над городом Тандерболт. Немедленно покиньте улицы!'
  escape = 'Мы потеряли связь со штабом. Слышите меня? Спасайтесь, кто может!'
}
foreach ($key in $lines.Keys) {
  $file = New-Object -ComObject SAPI.SpFileStream
  $file.Format.Type = 22
  $file.Open((Join-Path $folder.FullName "$key.wav"), 3, $false)
  try {
    $voice.AudioOutputStream = $file
    $voice.Rate = if($key -eq 'escape'){1} elseif ($key -eq 'live'){0} else {2}
    [void]$voice.Speak($lines[$key],0)
  } finally { $file.Close() }
}
Get-ChildItem $folder.FullName -Filter '*.wav' | Select-Object Name,Length

