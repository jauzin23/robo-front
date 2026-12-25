import { useLocation } from "react-router";
import { useEffect, useState } from "react";
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus, faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  deleteLicenca,
  licencaKeys,
  revokeLicenca,
  type Licenca,
} from "../api";
import { ConfirmModal } from "../components/ConfirmModal";
import { Page } from "../components/Page";
import {
  CreateLicencaModal,
  LicencaDrawer,
  LicencasTable,
  RenewLicencaModal,
  SecurityIncidentsModal,
} from "../features/licencas";

export function Licencas() {
  const queryClient = useQueryClient();

  // Modals & Drawer State
  const [createModalOpened, setCreateModalOpened] = useState(false);
  const [incidentsModalOpened, setIncidentsModalOpened] = useState(false);
  const [selectedLicencaId, setSelectedLicencaId] = useState<string | null>(
    null,
  );
  const [renewLicencaTarget, setRenewLicencaTarget] = useState<Licenca | null>(
    null,
  );
  const [revokeLicencaTarget, setRevokeLicencaTarget] =
    useState<Licenca | null>(null);
  const [deleteLicencaTarget, setDeleteLicencaTarget] =
    useState<Licenca | null>(null);

  const location = useLocation();
  useEffect(() => {
    if (location.state?.licenseId)
      setSelectedLicencaId(location.state.licenseId);
    if (location.state?.create) setCreateModalOpened(true);
  }, [location]);
  // Revoke Mutation
  const revokeMutation = useMutation({
    mutationFn: (id: string) => revokeLicenca(id),
    onSuccess: () => {
      notifications.show({
        title: "Licença Revogada",
        message: "A licença foi revogada e o HWID libertado com sucesso.",
        color: "warning",
      });
      setRevokeLicencaTarget(null);
      queryClient.invalidateQueries({ queryKey: licencaKeys.all });
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Erro ao revogar licença.";
      notifications.show({
        title: "Erro ao revogar",
        message: msg,
        color: "danger",
      });
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteLicenca(id),
    onSuccess: () => {
      notifications.show({
        title: "Licença Apagada",
        message: "O registo da licença foi removido da base de dados.",
        color: "success",
      });
      setDeleteLicencaTarget(null);
      if (selectedLicencaId === deleteLicencaTarget?.id) {
        setSelectedLicencaId(null);
      }
      queryClient.invalidateQueries({ queryKey: licencaKeys.all });
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Erro ao apagar licença.";
      notifications.show({
        title: "Erro ao apagar",
        message: msg,
        color: "danger",
      });
    },
  });

  const pageActions = (
    <>
      <Button
        variant="light"
        color="danger"
        leftSection={<FontAwesomeIcon icon={faShieldHalved} />}
        onClick={() => setIncidentsModalOpened(true)}
        data-testid="btn-security-incidents"
      >
        Incidentes de Segurança
      </Button>
      <Button
        variant="filled"
        color="brand"
        leftSection={<FontAwesomeIcon icon={faPlus} />}
        onClick={() => setCreateModalOpened(true)}
        data-testid="btn-new-licenca"
      >
        Nova Licença
      </Button>
    </>
  );

  return (
    <Page title="Gestão de Licenças" actions={pageActions}>
      {/* Licencas DataTable & Controls */}
      <LicencasTable
        onViewDetails={(lic) => setSelectedLicencaId(lic.id)}
        onRenew={(lic) => setRenewLicencaTarget(lic)}
        onRevoke={(lic) => setRevokeLicencaTarget(lic)}
        onDelete={(lic) => setDeleteLicencaTarget(lic)}
      />

      {/* Drawer: Licenca Details, Sessions & Parameters */}
      <LicencaDrawer
        licencaId={selectedLicencaId}
        opened={Boolean(selectedLicencaId)}
        onClose={() => setSelectedLicencaId(null)}
        onUpdated={() => {
          queryClient.invalidateQueries({ queryKey: licencaKeys.all });
        }}
      />

      {/* Modal: Create License */}
      <CreateLicencaModal
        opened={createModalOpened}
        onClose={() => setCreateModalOpened(false)}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: licencaKeys.all });
        }}
      />

      {/* Modal: Renew License */}
      <RenewLicencaModal
        licenca={renewLicencaTarget}
        opened={Boolean(renewLicencaTarget)}
        onClose={() => setRenewLicencaTarget(null)}
        onRenewed={() => {
          queryClient.invalidateQueries({ queryKey: licencaKeys.all });
        }}
      />

      {/* Modal: Security Incidents */}
      <SecurityIncidentsModal
        opened={incidentsModalOpened}
        onClose={() => setIncidentsModalOpened(false)}
      />

      {/* Confirm Revoke Modal */}
      <ConfirmModal
        opened={Boolean(revokeLicencaTarget)}
        onClose={() => setRevokeLicencaTarget(null)}
        title={`Revogar Licença — ${revokeLicencaTarget?.nome_utilizador || ""}`}
        description="Tens a certeza que pretendes revogar esta licença? O utilizador perderá o acesso imediatamente e qualquer sessão ativa será finalizada."
        confirmLabel="Revogar Licença"
        variant="warning"
        loading={revokeMutation.isPending}
        onConfirm={() => {
          if (revokeLicencaTarget) {
            revokeMutation.mutate(revokeLicencaTarget.id);
          }
        }}
      />

      {/* Confirm Delete Modal */}
      <ConfirmModal
        opened={Boolean(deleteLicencaTarget)}
        onClose={() => setDeleteLicencaTarget(null)}
        title={`Apagar Licença — ${deleteLicencaTarget?.nome_utilizador || ""}`}
        description="Atenção: Esta ação é definitiva e irreversível. O registo da licença, chaves associadas e histórico serão permanentemente removidos da base de dados."
        confirmLabel="Apagar Definitivamente"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteLicencaTarget) {
            deleteMutation.mutate(deleteLicencaTarget.id);
          }
        }}
      />
    </Page>
  );
}
