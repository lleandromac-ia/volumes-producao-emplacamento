### Volumes de Produção & Emplacamento (Brasil)

Painel analítico em HTML/CSS/JS puro (`painel-volumes.html`) com séries históricas de produção, vendas e emplacamento de autoveículos no Brasil.

**Como abrir**

1. **Recomendado (com atualização online):**
   ```bash
   npm install pdf-parse   # apenas na 1ª vez
   node server.js
   ```
   Abra [http://localhost:8080/painel-volumes.html](http://localhost:8080/painel-volumes.html) e use **Atualizar dados** para baixar os PDFs mais recentes da FENABRAVE.

2. **Arquivo estático:** abra `painel-volumes.html` no navegador (dados embutidos; sem botão de atualização remota).

**Atualizar dados manualmente (sem servidor):**
```bash
node update-dados.js
```
Baixa PDFs de **ano anterior + ano corrente**, extrai rankings por modelo/marca e atualiza `fenabrave_modelos.json` + dados embutidos no HTML.

**Fontes dos dados embutidos:**
- Produção e vendas dos fabricantes: ANFAVEA via SGS/BCB (séries 1373–1380)
- Emplacamento (séries): FENABRAVE via SGS/BCB (séries 7384–7387)
- Emplacamento por **modelo/marca**: informativos PDF da FENABRAVE — **2025 completo (12 meses)** e **2026 jan–jul** (meses futuros conforme publicação). Ex.: [julho/2026](https://www.fenabrave.org.br/portal/files/2026_07_02.pdf). Dados também em `fenabrave_modelos.json`.
- Marcas ANFAVEA: `anfavea_data_analysis.csv` (emplacamento por empresa/marca)

O painel inicia na seção **FENABRAVE por modelo**, com intervalo **De / Até** e gráfico de evolução mensal. Séries ANFAVEA/BCB ficam em seção recolhível abaixo.


