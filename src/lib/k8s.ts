import * as k8s from "@kubernetes/client-node";

export const kc = new k8s.KubeConfig();
kc.loadFromDefault();

export const coreV1 = kc.makeApiClient(k8s.CoreV1Api);
export const watch = new k8s.Watch(kc);
export const k8sExec = new k8s.Exec(kc);
