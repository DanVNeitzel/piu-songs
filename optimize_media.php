<?php
require_once __DIR__ . '/app/security.php';
piu_require_auth();
?>
<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Otimizar mídia · PIU Songs</title><link rel="stylesheet" href="assets/optimizer.css"><link rel="stylesheet" href="assets/phoenix2.css"><script src="assets/optimizer.js" defer></script></head>
<body><main>
<nav><a href="index.php">← Gerenciador</a><a href="index.html">Abrir biblioteca ↗</a></nav>
<header><span class="eyebrow">PIU SONGS / FERRAMENTAS</span><h1>Sua biblioteca, mais leve.</h1><p>Converta imagens e áudio de Songs pela API local com FFmpeg. Compare o resultado e use versões menores no carregamento da biblioteca.</p></header>
<section class="stats" aria-label="Resumo"><article><span>Mídias encontradas</span><strong id="count">—</strong></article><article><span>Tamanho original</span><strong id="original">—</strong></article><article><span>Após conversão / seleção</span><strong id="after">—</strong></article><article><span>Economia / seleção</span><strong id="saved">—</strong></article></section>
<section class="panel"><div class="section-title"><h2>1. Escolha a compressão</h2><span>Destino definido por você</span></div>
<fieldset id="profiles"><legend>Perfil de conversão</legend>
<label><input type="radio" name="profile" value="balanced" checked><b>Equilibrado</b><span>WebP 75 · até 1280 px<br>MP3 estéreo · 128 kbps</span></label>
<label><input type="radio" name="profile" value="small"><b>Mais leve</b><span>WebP 60 · até 960 px<br>MP3 estéreo · 96 kbps</span></label>
<label><input type="radio" name="profile" value="tiny"><b>Máxima redução</b><span>WebP 45 · até 640 px<br>MP3 estéreo · 64 kbps</span></label></fieldset>
<p class="muted">Compressão com perda: maior redução pode diminuir a nitidez e a qualidade do som. Imagens mantêm a proporção. O áudio mantém a duração integral. Arquivos que não diminuírem são descartados.</p>
<label for="destination"><b>Após converter os arquivos selecionados</b></label>
<select id="destination"><option value="keep">Preservar originais e criar cópias leves</option><option value="replace">Substituir originais pelas versões leves</option></select>
<p id="destinationNote" class="muted">As cópias ficam em optimized/. Os arquivos em Songs não são alterados.</p>
<div class="actions"><button id="scan">Analisar Songs</button><button id="convert" class="primary" disabled>Converter selecionados</button><button id="stop" disabled>Pausar após arquivo atual</button></div>
<progress id="progress" max="1" value="0" aria-label="Progresso da conversão"></progress><p id="status" role="status" aria-live="polite">Pronto para analisar a biblioteca.</p></section>
<section class="panel"><div class="section-title"><h2>2. Confira os arquivos</h2><span id="selection">Nenhum selecionado</span></div>
<div class="filters"><input id="search" type="search" placeholder="Buscar pelo caminho…" aria-label="Buscar arquivos"><select id="type" aria-label="Tipo de mídia"><option value="">Imagens e áudio</option><option value="image">Somente imagens</option><option value="audio">Somente áudio</option></select><button id="select">Selecionar filtrados</button><button id="clear">Limpar seleção</button></div>
<div class="table-wrap"><table><thead><tr><th>Selecionar</th><th>Arquivo</th><th>Original</th><th>Versão leve</th><th>Resultado / prévia</th></tr></thead><tbody id="files"></tbody></table></div><div class="actions"><button id="previous">Anterior</button><span id="page">0 arquivos</span><button id="next">Próxima</button></div><p id="other" class="muted"></p></section>
<section class="panel"><h2>3. Usar no carregamento</h2><p>Se preservou os originais, ative as cópias leves para a biblioteca deste projeto. Se escolheu substituir, a versão leve já estará em Songs, com os caminhos atualizados no catálogo e nas tags de mídia dos charts SSC/SM. Gere novamente o catálogo antes de publicar para atualizar os metadados.</p><div class="actions"><button id="activate" class="primary" disabled>Ativar cópias leves</button><button id="disable">Desativar cópias leves</button><button id="report" disabled>Baixar relatório JSON</button></div><p class="muted">Desativar cópias leves altera apenas o mapeamento; não desfaz substituições em Songs. Cada substituição guarda um backup privado em .runtime/media-backups/, identificado no relatório. Para outro player ou hospedagem, publique as mídias e gere novamente a exportação; PHP e a API funcionam somente no servidor local.</p></section>
</main></body></html>
