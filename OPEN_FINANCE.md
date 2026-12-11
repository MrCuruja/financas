# Open Finance v2 — etapa 1

Backend de diagnóstico somente leitura. A função retorna contagens, não movimentações nem saldos. Nenhuma migração ou exclusão. A interface original continua intacta.

Antes de publicar: revisar regras existentes do Firestore (especialmente finance_v2, sem acesso direto de clientes nesta etapa), confirmar UID do usuário no Authentication e criar FINANCE_OWNER_UID no Secret Manager. Não publicar regras substitutas sem revisão.

No Windows, use uma cópia separada do repositório na branch open-finance-v2, execute npm.cmd install e npm.cmd test na pasta functions. Não publique até revisar regras e configuração. Os três secrets PLUGGY_* já devem existir.

Próxima etapa: validar leitura de contas e transações, implementar paginação, idempotência, revisão de conciliação e integração à interface.
