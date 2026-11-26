import type { ProblemDetails } from "@/types/api";

export interface FriendlyApiError {
  readonly title: string;
  readonly description: string;
  readonly items: readonly string[];
}

const FIELD_LABELS_PT_BR: Readonly<Record<string, string>> = {
  "body.organization_name": "Nome da empresa",
  "body.organization_slug": "Identificador da empresa",
  "body.document_cnpj": "CPF ou CNPJ",
  "body.owner_full_name": "Nome completo",
  "body.owner_email": "E-mail",
  "body.owner_password": "Senha",
  "body.email": "E-mail",
  "body.password": "Senha",
  "body.name": "Nome / Razão social",
  "body.document_cpf_cnpj": "CPF ou CNPJ",
  "body.phone_whatsapp": "WhatsApp",
  "body.serial_number": "Número de série",
  "body.cloud_p2p_id": "ID Cloud P2P",
  "body.valid_days": "Validade",
};

function getErrorSlug(typeUri: string): string {
  const parts = typeUri.split("/");
  return (parts[parts.length - 1] ?? "").toLowerCase();
}

function looksPortuguese(text: string): boolean {
  return /[áéíóúãõçêôâà]/i.test(text);
}

function formatValidationFieldHint(
  field: string | undefined,
  rawMessage: string | undefined
): string | null {
  if (!field) return null;
  const label = FIELD_LABELS_PT_BR[field];
  if (!label) return null;

  const msg = (rawMessage ?? "").toLowerCase();
  if (msg.includes("email")) return `${label}: informe um e-mail válido.`;
  if (msg.includes("at least")) return `${label}: quantidade mínima de caracteres não atingida.`;
  if (msg.includes("at most")) return `${label}: excede o limite máximo de caracteres.`;
  if (msg.includes("pattern") || msg.includes("match")) {
    return `${label}: formato inválido.`;
  }
  return `${label}: valor inválido.`;
}

export function formatProblemForUser(
  problem: ProblemDetails,
  fallbackTitle = "Não foi possível concluir a operação"
): FriendlyApiError {
  const slug = getErrorSlug(problem.type);
  const detailLower = problem.detail.toLowerCase();
  const titleLower = problem.title.toLowerCase();

  if (detailLower.includes("catalog has no active items")) {
    return {
      title: "Catálogo sem equipamentos",
      description:
        "Cadastre equipamentos ativos no catálogo antes de calcular o dimensionamento.",
      items: [],
    };
  }

  if (
    slug === "topology-incompatible" ||
    detailLower.includes("no compatible recorder") ||
    detailLower.includes("compatible recorder")
  ) {
    return {
      title: "Topologia incompatível com o catálogo",
      description:
        "Nenhum gravador disponível no catálogo comporta essa combinação de câmeras e canais.",
      items: [],
    };
  }

  if (slug === "storage-capacity-exceeded") {
    return {
      title: "Capacidade de armazenamento excedida",
      description:
        "O volume de gravação solicitado ultrapassa a capacidade dos HDs ou gravadores cadastrados.",
      items: [],
    };
  }

  if (slug === "insufficient-stock") {
    const stockItems = (problem.errors ?? [])
      .filter(
        (item) =>
          item.sku &&
          item.available_quantity !== undefined &&
          item.requested_quantity !== undefined
      )
      .map(
        (item) =>
          `SKU ${item.sku}: ${item.available_quantity} un. disponíveis (${item.requested_quantity} solicitadas).`
      );
    return {
      title: "Estoque insuficiente",
      description:
        "Alguns itens não possuem saldo disponível para concluir a aprovação.",
      items: stockItems,
    };
  }

  if (slug === "concurrency-conflict" || problem.status === 409) {
    return {
      title: "Conflito de atualização",
      description:
        "Este registro foi alterado recentemente. Atualize a página e tente novamente.",
      items: [],
    };
  }

  if (slug === "authentication-failed" || problem.status === 401) {
    return {
      title: "Falha no acesso",
      description: "E-mail ou senha incorretos, ou sua sessão expirou.",
      items: [],
    };
  }

  if (slug === "demo-seed-protected") {
    return {
      title: "Item protegido no modo demonstração",
      description: "Este item padrão da demonstração não pode ser removido.",
      items: [],
    };
  }

  if (
    slug === "role-permission-denied" ||
    slug === "tenant-access-denied" ||
    problem.status === 403
  ) {
    return {
      title: "Permissão insuficiente",
      description: "Seu perfil não tem autorização para realizar esta ação.",
      items: [],
    };
  }

  if (slug === "resource-not-found" || problem.status === 404) {
    return {
      title: "Registro não encontrado",
      description: "O item solicitado não existe ou não está mais disponível.",
      items: [],
    };
  }

  if (slug === "rate-limit-exceeded" || problem.status === 429) {
    return {
      title: "Muitas tentativas",
      description: "Aguarde alguns instantes antes de tentar novamente.",
      items: [],
    };
  }

  if (slug === "invalid-state-transition") {
    return {
      title: "Ação indisponível neste status",
      description:
        "Esta operação não pode ser executada no estado atual do registro.",
      items: [],
    };
  }

  if (
    detailLower.includes("multiple organizations") ||
    detailLower.includes("organization_slug")
  ) {
    return {
      title: "Informe a organização",
      description:
        "Este e-mail está vinculado a mais de uma empresa. Informe o identificador da organização para entrar.",
      items: [],
    };
  }

  if (
    detailLower.includes("slug") &&
    (detailLower.includes("already") ||
      detailLower.includes("exists") ||
      detailLower.includes("in use"))
  ) {
    return {
      title: "Identificador já em uso",
      description: "Escolha outro identificador para a sua empresa.",
      items: [],
    };
  }

  if (
    detailLower.includes("email") &&
    (detailLower.includes("already") ||
      detailLower.includes("exists") ||
      detailLower.includes("in use"))
  ) {
    return {
      title: "E-mail já cadastrado",
      description: "Já existe uma conta utilizando este endereço de e-mail.",
      items: [],
    };
  }

  if (
    detailLower.includes("serial") &&
    (detailLower.includes("already") ||
      detailLower.includes("exists") ||
      detailLower.includes("duplicate"))
  ) {
    return {
      title: "Número de série já registrado",
      description:
        "Este número de série já está vinculado a outro equipamento.",
      items: [],
    };
  }

  if (
    detailLower.includes("checklist") ||
    (detailLower.includes("photo") && detailLower.includes("work order"))
  ) {
    return {
      title: "Pendências na Ordem de Serviço",
      description:
        "Conclua todas as etapas do checklist, envie ao menos uma foto e registre todos os números de série.",
      items: [],
    };
  }

  if (
    detailLower.includes("quota") ||
    detailLower.includes("max_users") ||
    detailLower.includes("storage limit")
  ) {
    return {
      title: "Limite do plano atingido",
      description:
        "Sua organização atingiu o limite configurado para este recurso.",
      items: [],
    };
  }

  if (
    problem.status === 422 &&
    (detailLower.includes("schema validation") ||
      titleLower.includes("request validation"))
  ) {
    const hints = (problem.errors ?? [])
      .map((err) => formatValidationFieldHint(err.field, err.message))
      .filter((hint): hint is string => hint !== null);
    return {
      title: "Dados inválidos",
      description:
        hints.length > 0
          ? "Revise os campos informados:"
          : "Revise os campos preenchidos e tente novamente.",
      items: hints,
    };
  }

  if (problem.status >= 500) {
    return {
      title: "Erro temporário no servidor",
      description:
        "Não foi possível concluir a operação agora. Tente novamente em alguns instantes.",
      items: [],
    };
  }

  return {
    title: fallbackTitle,
    description: looksPortuguese(problem.detail)
      ? problem.detail
      : "Verifique os dados informados e tente novamente.",
    items: [],
  };
}
