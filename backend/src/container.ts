/**
 * Composição de dependências do smartfrank.
 * Cada task do núcleo adiciona seus serviços aqui; rotas e boot recebem o Container pronto.
 */
export interface ContainerOptions {
  dataDir: string;
}

export interface Container {
  dataDir: string;
}

export function buildContainer(opts: ContainerOptions): Container {
  return { dataDir: opts.dataDir };
}
